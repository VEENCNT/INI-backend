import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { createClient, type RedisClientType } from 'redis';

export type AppRedisClient = RedisClientType;

/**
 * Общий клиент Redis для нужд приложения (лента, кэш).
 * Клиент для express-session создаётся отдельно в main.ts,
 * чтобы не зависеть от порядка инициализации Nest-модулей.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: AppRedisClient | null = null;

  async onModuleInit(): Promise<void> {
    const client = createClient({
      url: process.env.REDIS_URL ?? 'redis://localhost:6379',
    });

    client.on('error', (error: Error) => {
      this.logger.error(`Ошибка Redis: ${error.message}`);
    });

    await client.connect();
    this.client = client;
    this.logger.log('Подключение к Redis установлено');
  }

  getClient(): AppRedisClient {
    if (!this.client) {
      throw new Error('Клиент Redis ещё не подключён');
    }
    return this.client;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client?.isOpen) {
      await this.client.quit().catch((error: Error) => {
        this.logger.error(
          `Не удалось закрыть соединение с Redis: ${error.message}`,
        );
      });
    }
    this.client = null;
  }
}
