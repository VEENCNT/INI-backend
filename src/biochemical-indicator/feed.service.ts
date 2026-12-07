import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { BiochemicalIndicator } from './entities/biochemical-indicator.entity.js';
import { RedisService } from '../redis/redis.service.js';
import {
  BiochemicalIndicatorFeedResponseDto,
  FeedSessionResponseDto,
  formatBiochemicalIndicatorResponse,
} from './dto/biochemical-indicator-response.dto.js';

/** Сколько карточек формируется в одной ленте */
export const FEED_SIZE = 100;
/** Время жизни ленты в Redis (совпадает с временем жизни сессии) */
const FEED_TTL_SECONDS = 60 * 60 * 24;
/** Время жизни блокировки ленты при параллельных запросах */
const FEED_LOCK_TIMEOUT_MS = 5_000;
/** Префикс ключей Redis для ленты */
export const FEED_KEY_PREFIX = 'biochemical:feed';

interface FeedState {
  batch: number;
  cursor: number;
  total: number;
}

/**
 * Лента карточек в Redis.
 *
 * Для каждого гостя (по идентификатору сессии) или авторизованного
 * пользователя (по user_id) формируется лента из 100 случайных
 * неповторяющихся опубликованных показателей. Карточки получают
 * порядковые номера 1..100. После просмотра всех 100 карточек
 * формируется следующая лента.
 *
 * Ключи Redis:
 *   biochemical:feed:<owner>:state — hash { batch, cursor, total, createdAt }
 *   biochemical:feed:<owner>:cards — list из 100 indicator_id
 * где owner = guest:<sessionID> или user:<userId>.
 */
@Injectable()
export class FeedService {
  private readonly logger = new Logger(FeedService.name);

  constructor(
    @InjectRepository(BiochemicalIndicator)
    private readonly indicatorRepository: Repository<BiochemicalIndicator>,

    @InjectDataSource()
    private readonly dataSource: DataSource,

    private readonly redisService: RedisService,
  ) {}

  /**
   * Возвращает карточку ленты для гостя или пользователя.
   * При первом обращении лента формируется, при next=true курсор
   * сдвигается вперёд, а после 100-й карточки формируется новая лента.
   *
   * Изменения курсора сериализуются блокировкой в Redis, чтобы два
   * параллельных запроса next=true не выдали одну и ту же карточку.
   */
  async getFeedCard(
    ownerKey: string,
    currentUserId: number | null,
    next: boolean,
  ): Promise<BiochemicalIndicatorFeedResponseDto> {
    return this.withFeedLock(ownerKey, () =>
      this.getFeedCardUnlocked(ownerKey, currentUserId, next),
    );
  }

  private async getFeedCardUnlocked(
    ownerKey: string,
    currentUserId: number | null,
    next: boolean,
  ): Promise<BiochemicalIndicatorFeedResponseDto> {
    let state = await this.readState(ownerKey);

    if (!state) {
      state = await this.createBatch(ownerKey, 1);
      this.logger.log(`Сформирована лента #${state.batch} для ${ownerKey}`);
    } else if (next) {
      state = await this.advance(ownerKey, state);
      if (state.cursor === 0) {
        this.logger.log(
          `Сформирована новая лента #${state.batch} для ${ownerKey}`,
        );
      }
    }

    // Если карточка была удалена между запросами — пропускаем её
    // и берём следующую (не более двух полных лент подряд).
    const maxAttempts = state.total * 2 + FEED_SIZE;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (state.cursor >= state.total) {
        state = await this.createBatch(ownerKey, state.batch + 1);
        continue;
      }

      const indicatorId = await this.getCardIdAt(ownerKey, state.cursor);

      if (indicatorId !== null) {
        const indicator = await this.indicatorRepository.findOne({
          where: { indicatorId, status: 'FORMED' },
          relations: { likes: true },
        });

        if (indicator) {
          await this.touch(ownerKey);
          return Object.assign(
            formatBiochemicalIndicatorResponse(indicator, currentUserId),
            {
              feedPosition: state.cursor + 1,
              feedTotal: state.total,
              feedBatch: state.batch,
            },
          );
        }
      }

      state = await this.advance(ownerKey, state);
    }

    throw new ServiceUnavailableException(
      'Не удалось сформировать ленту карточек',
    );
  }

  /**
   * Содержимое ленты из Redis: 100 карточек с порядковыми номерами.
   */
  async getFeedSnapshot(
    ownerKey: string,
  ): Promise<FeedSessionResponseDto | null> {
    const state = await this.readState(ownerKey);

    if (!state) {
      return null;
    }

    const ids = await this.redisService
      .getClient()
      .lRange(this.cardsKey(ownerKey), 0, -1);

    // Просмотр ленты в интерфейсе тоже продлевает её жизнь
    await this.touch(ownerKey);

    return {
      ownerType: ownerKey.startsWith('user:') ? 'user' : 'guest',
      batch: state.batch,
      cursor: state.cursor,
      total: state.total,
      cards: ids.map((id, index) => ({
        position: index + 1,
        indicatorId: Number(id),
      })),
    };
  }

  private stateKey(ownerKey: string): string {
    return `${FEED_KEY_PREFIX}:${ownerKey}:state`;
  }

  private cardsKey(ownerKey: string): string {
    return `${FEED_KEY_PREFIX}:${ownerKey}:cards`;
  }

  private async readState(ownerKey: string): Promise<FeedState | null> {
    const raw = await this.redisService
      .getClient()
      .hGetAll(this.stateKey(ownerKey));

    if (!raw || raw.batch === undefined) {
      return null;
    }

    return {
      batch: Number(raw.batch),
      cursor: Number(raw.cursor ?? 0),
      total: Number(raw.total ?? 0),
    };
  }

  /**
   * Формирует новую ленту: 100 случайных неповторяющихся карточек.
   * Сохраняет их в Redis одним pipeline-запросом.
   */
  private async createBatch(
    ownerKey: string,
    batch: number,
  ): Promise<FeedState> {
    const ids = await this.pickRandomIndicatorIds();

    if (ids.length === 0) {
      throw new ServiceUnavailableException(
        'Нет опубликованных показателей для формирования ленты',
      );
    }

    const client = this.redisService.getClient();
    const cardsKey = this.cardsKey(ownerKey);
    const stateKey = this.stateKey(ownerKey);

    await client
      .multi()
      .del(cardsKey)
      .rPush(cardsKey, ids.map(String))
      .hSet(stateKey, {
        batch: String(batch),
        cursor: '0',
        total: String(ids.length),
        createdAt: new Date().toISOString(),
      })
      .expire(cardsKey, FEED_TTL_SECONDS)
      .expire(stateKey, FEED_TTL_SECONDS)
      .exec();

    return { batch, cursor: 0, total: ids.length };
  }

  /** Возвращает 100 случайных идентификаторов опубликованных показателей. */
  private async pickRandomIndicatorIds(): Promise<number[]> {
    const rows: Array<{ indicator_id: number | string }> =
      await this.dataSource.query(
        `SELECT indicator_id
         FROM biochemical_indicators
        WHERE status = $1
        ORDER BY random()
        LIMIT $2`,
        ['FORMED', FEED_SIZE],
      );

    return rows.map((row) => Number(row.indicator_id));
  }

  private async getCardIdAt(
    ownerKey: string,
    position: number,
  ): Promise<number | null> {
    const value = await this.redisService
      .getClient()
      .lIndex(this.cardsKey(ownerKey), position);

    return value === null ? null : Number(value);
  }

  /**
   * Сдвигает курсор на следующую карточку.
   * Если текущая лента закончилась — создаёт новую.
   */
  private async advance(
    ownerKey: string,
    state: FeedState,
  ): Promise<FeedState> {
    if (state.cursor + 1 >= state.total) {
      return this.createBatch(ownerKey, state.batch + 1);
    }

    const nextState: FeedState = { ...state, cursor: state.cursor + 1 };

    await this.redisService
      .getClient()
      .multi()
      .hSet(this.stateKey(ownerKey), {
        cursor: String(nextState.cursor),
        batch: String(nextState.batch),
      })
      .expire(this.stateKey(ownerKey), FEED_TTL_SECONDS)
      .exec();

    return nextState;
  }

  /** Продлевает время жизни ленты при каждом просмотре. */
  private async touch(ownerKey: string): Promise<void> {
    await this.redisService
      .getClient()
      .multi()
      .expire(this.stateKey(ownerKey), FEED_TTL_SECONDS)
      .expire(this.cardsKey(ownerKey), FEED_TTL_SECONDS)
      .exec();
  }

  /**
   * Блокировка на владельца ленты: защищает от гонок при параллельных
   * запросах (два next=true не должны вернуть одну и ту же карточку).
   */
  private async withFeedLock<T>(
    ownerKey: string,
    action: () => Promise<T>,
  ): Promise<T> {
    const client = this.redisService.getClient();
    const lockKey = `${FEED_KEY_PREFIX}:${ownerKey}:lock`;
    const token = randomUUID();
    const deadline = Date.now() + FEED_LOCK_TIMEOUT_MS;

    while (Date.now() < deadline) {
      const acquired = await client.set(lockKey, token, {
        condition: 'NX',
        expiration: { type: 'PX', value: FEED_LOCK_TIMEOUT_MS },
      });

      if (acquired) {
        try {
          return await action();
        } finally {
          await this.releaseLock(lockKey, token);
        }
      }

      await this.delay(10 + Math.floor(Math.random() * 20));
    }

    throw new ServiceUnavailableException('Лента занята, повторите запрос');
  }

  /** Снимает блокировку, только если она всё ещё принадлежит этому токену. */
  private async releaseLock(lockKey: string, token: string): Promise<void> {
    const script = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end`;

    try {
      await this.redisService
        .getClient()
        .eval(script, { keys: [lockKey], arguments: [token] });
    } catch (error) {
      this.logger.warn(`Не удалось снять блокировку ленты: ${String(error)}`);
    }
  }

  private delay(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }
}
