import 'reflect-metadata';

import { createDataSource } from './data-source.js';

const dataSource = createDataSource({ synchronize: true });

async function run() {
  await dataSource.initialize();
  await dataSource.synchronize();
  console.log('Миграции выполнены успешно.');
  console.log('Индексы:');
  const indexes: Array<{ indexname: string }> = await dataSource.query(
    `SELECT indexname
       FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename IN ('biochemical_indicators', 'likes')
      ORDER BY indexname`,
  );
  for (const index of indexes) {
    console.log(`  - ${index.indexname}`);
  }
  await dataSource.destroy();
  process.exit(0);
}

run().catch((err) => {
  console.error('Ошибка миграций:', err);
  process.exit(1);
});
