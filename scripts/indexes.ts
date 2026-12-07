import 'dotenv/config';
import 'reflect-metadata';

import { createDataSource } from './data-source.js';
import {
  DROP_INDEXES_SQL_FILE,
  INDEXES_SQL_FILE,
  executeSqlFile,
} from './sql-files.js';

/**
 * Управление индексами из database/indexes.sql.
 *
 *   npm run indexes:create   — создать индексы
 *   npm run indexes:drop     — удалить индексы (для замера времени без них)
 *   npm run indexes:status   — показать текущие индексы
 */

interface IndexRow {
  indexname: string;
  indexdef: string;
}

async function printIndexStatus(): Promise<void> {
  const dataSource = createDataSource();
  await dataSource.initialize();

  try {
    const indexes: IndexRow[] = await dataSource.query(
      `SELECT indexname, indexdef
         FROM pg_indexes
        WHERE schemaname = 'public'
          AND tablename IN ('biochemical_indicators', 'likes')
        ORDER BY indexname`,
    );

    if (indexes.length === 0) {
      console.log('Индексов не найдено.');
      return;
    }

    console.log(`Индексы (${indexes.length}):`);
    for (const index of indexes) {
      const managed = index.indexname.startsWith('idx_') ? ' [+]' : '';
      console.log(`  ${index.indexname}${managed}`);
      console.log(`      ${index.indexdef}`);
    }
  } finally {
    await dataSource.destroy();
  }
}

async function run() {
  const action = process.argv[2] ?? 'status';

  if (action === 'status') {
    await printIndexStatus();
    return;
  }

  if (action !== 'create' && action !== 'drop') {
    console.error('Использование: tsx scripts/indexes.ts [create|drop|status]');
    process.exitCode = 1;
    return;
  }

  const dataSource = createDataSource();
  await dataSource.initialize();

  try {
    await executeSqlFile(
      dataSource,
      action === 'create' ? INDEXES_SQL_FILE : DROP_INDEXES_SQL_FILE,
    );
    console.log(action === 'create' ? 'Индексы созданы.' : 'Индексы удалены.');
  } finally {
    await dataSource.destroy();
  }
}

run().catch((error) => {
  console.error('Ошибка управления индексами:', error);
  process.exit(1);
});
