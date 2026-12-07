import 'dotenv/config';
import 'reflect-metadata';

import { randomUUID } from 'node:crypto';

import { createDataSource } from './data-source.js';
import { BiochemicalIndicator } from '../src/biochemical-indicator/entities/biochemical-indicator.entity.js';

/**
 * Генерация большого количества услуг (биохимических показателей)
 * для демонстрации пагинации и работы индексов.
 *
 * Запуск:
 *   npm run seed
 *   npm run seed -- --count=150000 --batch=2000
 *
 * По умолчанию добавляется 100 000 записей, существующие данные не удаляются.
 */

const DEFAULT_COUNT = 100_000;
const DEFAULT_BATCH_SIZE = 1_000;
/** PostgreSQL принимает максимум 65535 параметров на запрос; 11 полей на строку */
const MAX_BATCH_SIZE = 5_000;
/** Уникальный суффикс запуска: защищает от дублей title при повторных запусках */
const RUN_TOKEN = randomUUID().slice(0, 4);

const ANALYTES = [
  {
    name: 'Альбумин',
    description: 'Основной белок плазмы крови, отражает состояние питания',
  },
  { name: 'Холестерин общий', description: 'Показатель липидного обмена' },
  {
    name: 'Лимфоциты',
    description: 'Клетки иммунной системы, показатель иммунного статуса',
  },
  {
    name: 'Гемоглобин',
    description: 'Белок эритроцитов, переносящий кислород',
  },
  { name: 'Ферритин', description: 'Запас железа в организме' },
  { name: 'Креатинин', description: 'Показатель работы почек' },
  {
    name: 'Мочевина',
    description: 'Продукт белкового обмена, фильтруется почками',
  },
  { name: 'Глюкоза', description: 'Основной источник энергии клеток' },
  {
    name: 'Билирубин общий',
    description: 'Показатель работы печени и желчевыводящих путей',
  },
  { name: 'АЛТ', description: 'Аланинаминотрансфераза, фермент печени' },
  {
    name: 'АСТ',
    description: 'Аспартатаминотрансфераза, фермент печени и сердца',
  },
  { name: 'Триглицериды', description: 'Показатель липидного обмена' },
  {
    name: 'Кальций общий',
    description: 'Минеральный обмен, состояние костной ткани',
  },
  { name: 'Железо сыворотки', description: 'Показатель обмена железа' },
  { name: 'Фосфор неорганический', description: 'Минеральный обмен' },
  {
    name: 'Магний',
    description: 'Макроэлемент, участвует в работе нервной системы',
  },
  {
    name: 'Тромбоциты',
    description: 'Клетки крови, отвечающие за свёртываемость',
  },
  { name: 'Лейкоциты', description: 'Клетки крови, показатель воспаления' },
  { name: 'С-реактивный белок', description: 'Маркер острого воспаления' },
  {
    name: 'Тиреотропный гормон',
    description: 'Регулятор работы щитовидной железы',
  },
  {
    name: 'Витамин D',
    description: 'Жирорастворимый витамин, влияет на кости и иммунитет',
  },
  {
    name: 'Фолиевая кислота',
    description: 'Витамин группы B, участвует в кроветворении',
  },
  { name: 'Инсулин', description: 'Гормон, регулирующий уровень глюкозы' },
  { name: 'ПСА общий', description: 'Простат-специфический антиген' },
];

const LEVELS = [
  'Крайне низкий',
  'Низкий',
  'Нижняя граница нормы',
  'Нормальный',
  'Верхняя граница нормы',
  'Повышенный',
  'Высокий',
  'Крайне высокий',
];

const MAX_CONCENTRATION = 5000;

function parseArgs(argv: string[]) {
  const getValue = (name: string, fallback: number): number => {
    const prefix = `--${name}=`;
    const raw = argv.find((arg) => arg.startsWith(prefix));
    if (!raw) {
      return fallback;
    }
    const value = Number(raw.slice(prefix.length));
    return Number.isFinite(value) && value > 0 ? Math.trunc(value) : fallback;
  };

  return {
    count: getValue('count', DEFAULT_COUNT),
    batchSize: Math.min(getValue('batch', DEFAULT_BATCH_SIZE), MAX_BATCH_SIZE),
  };
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomFloat(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function pick<T>(items: T[]): T {
  return items[randomInt(0, items.length - 1)];
}

function randomPastDate(maxDaysAgo: number): Date {
  const millisecondsAgo = randomInt(0, maxDaysAgo * 24 * 60 * 60 * 1000);
  return new Date(Date.now() - millisecondsAgo);
}

interface MediaUrls {
  imageUrl: string;
  videoUrl: string;
}

function buildIndicatorRow(
  index: number,
  creatorIds: number[],
  media: MediaUrls[],
): Partial<BiochemicalIndicator> {
  const analyte = pick(ANALYTES);
  const level = pick(LEVELS);
  const randomMedia = pick(media);

  // Ширина интервала 1..150 ед. даёт наглядную фильтрацию по концентрации:
  // при значении 120 или 4800 под фильтр попадает около 1-3% записей.
  const width = randomFloat(1, 150);
  const lowerReferenceLimit = round2(randomFloat(0, MAX_CONCENTRATION - width));
  const upperReferenceLimit = round2(lowerReferenceLimit + width);

  const createdAt = randomPastDate(365 * 3);
  const formedAt = new Date(
    createdAt.getTime() + randomInt(1, 60 * 24) * 60 * 1000,
  );

  return {
    title: `${level} ${analyte.name} (${index}-${RUN_TOKEN})`,
    description: `${analyte.description}. Уровень: ${level.toLowerCase()}.`,
    lowerReferenceLimit,
    upperReferenceLimit,
    imageUrl: randomMedia.imageUrl,
    videoUrl: randomMedia.videoUrl,
    status: 'FORMED',
    creatorId: pick(creatorIds),
    createdAt,
    formedAt,
  };
}

async function run() {
  const { count, batchSize } = parseArgs(process.argv.slice(2));
  const dataSource = createDataSource();

  await dataSource.initialize();

  try {
    const userRows: Array<{ user_id: number }> = await dataSource.query(
      'SELECT user_id FROM users ORDER BY user_id',
    );

    let creatorIds = userRows.map((row) => Number(row.user_id));

    if (creatorIds.length === 0) {
      const inserted: Array<{ user_id: number }> = await dataSource.query(
        `INSERT INTO users (login, password_hash)
         VALUES ('seed_user', 'seed')
         RETURNING user_id`,
      );
      creatorIds = inserted.map((row) => Number(row.user_id));
      console.log(
        'Создан служебный пользователь seed_user (в таблице users не было записей).',
      );
    }

    const mediaRows: Array<{ image_url: string; video_url: string }> =
      await dataSource.query(
        `SELECT image_url, video_url
         FROM biochemical_indicators
        WHERE status = 'FORMED'
        ORDER BY indicator_id
        LIMIT 20`,
      );

    const media: MediaUrls[] =
      mediaRows.length > 0
        ? mediaRows.map((row) => ({
            imageUrl: row.image_url,
            videoUrl: row.video_url,
          }))
        : [
            {
              imageUrl: 'http://localhost:9000/media/placeholder.png',
              videoUrl: 'http://localhost:9000/media/placeholder.mp4',
            },
          ];

    const existing: Array<{ count: string }> = await dataSource.query(
      'SELECT count(*)::text AS count FROM biochemical_indicators',
    );
    const startIndex = Number(existing[0]?.count ?? 0) + 1;

    const repository = dataSource.getRepository(BiochemicalIndicator);
    const startedAt = Date.now();

    for (let offset = 0; offset < count; offset += batchSize) {
      const size = Math.min(batchSize, count - offset);
      const rows: Array<Partial<BiochemicalIndicator>> = [];

      for (let i = 0; i < size; i += 1) {
        rows.push(
          buildIndicatorRow(startIndex + offset + i, creatorIds, media),
        );
      }

      await repository
        .createQueryBuilder()
        .insert()
        .into(BiochemicalIndicator)
        .values(rows)
        .updateEntity(false)
        .execute();

      const inserted = offset + size;
      if (inserted % 10_000 === 0 || inserted === count) {
        const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
        console.log(`Вставлено ${inserted} из ${count} записей (${elapsed} с)`);
      }
    }

    await dataSource.query('ANALYZE biochemical_indicators');

    const totals: Array<{ total: string; formed: string }> =
      await dataSource.query(
        `SELECT count(*)::text AS total,
              count(*) FILTER (WHERE status = 'FORMED')::text AS formed
         FROM biochemical_indicators`,
      );

    console.log('');
    console.log('Готово.');
    console.log(`  Добавлено записей: ${count}`);
    console.log(`  Всего в таблице: ${totals[0].total}`);
    console.log(`  Опубликованных (FORMED): ${totals[0].formed}`);
    console.log(
      `  Время выполнения: ${((Date.now() - startedAt) / 1000).toFixed(1)} с`,
    );
  } finally {
    await dataSource.destroy();
  }
}

run().catch((error) => {
  console.error('Ошибка генерации данных:', error);
  process.exit(1);
});
