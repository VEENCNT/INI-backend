import 'dotenv/config';
import 'reflect-metadata';

import { DataSource } from 'typeorm';

import { User } from '../src/biochemical-indicator/entities/user.entity.js';
import { BiochemicalIndicator } from '../src/biochemical-indicator/entities/biochemical-indicator.entity.js';
import { Like } from '../src/biochemical-indicator/entities/like.entity.js';

/**
 * Единая конфигурация подключения к БД для служебных скриптов
 * (миграции, генерация данных, индексы, бенчмарк).
 */
export function createDataSource(
  options: { synchronize?: boolean } = {},
): DataSource {
  return new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5433', 10),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    entities: [User, BiochemicalIndicator, Like],
    synchronize: options.synchronize ?? false,
  });
}
