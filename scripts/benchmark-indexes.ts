import 'dotenv/config';
import 'reflect-metadata';

import type { DataSource } from 'typeorm';

import { createDataSource } from './data-source.js';
import {
  DROP_INDEXES_SQL_FILE,
  INDEXES_SQL_FILE,
  executeSqlFile,
} from './sql-files.js';

/**
 * Замер времени запросов с индексами и без индексов.
 *
 *   npm run benchmark:indexes
 *
 * Скрипт:
 *   1. создаёт индексы из database/indexes.sql;
 *   2. выполняет запросы приложения (фильтр по концентрации, глубокая пагинация);
 *   3. удаляет индексы и повторяет замеры;
 *   4. в любом случае восстанавливает индексы.
 *
 * Время — медиана из трёх запусков EXPLAIN ANALYZE после прогрева.
 */

const RUNS = 3;

interface BenchmarkQuery {
  name: string;
  sql: string;
  params: Array<string | number>;
  countSql: string;
  countParams: Array<string | number>;
}

interface Measurement {
  medianMs: number;
  planningMs: number;
  nodes: string;
  totalRows: number;
}

const concentrationFilter = `SELECT indicator_id,
       title,
       lower_reference_limit,
       upper_reference_limit
  FROM biochemical_indicators
 WHERE status = $1
   AND lower_reference_limit <= $2
   AND upper_reference_limit >= $2`;

const concentrationCount = `SELECT count(*)::int AS n
  FROM biochemical_indicators
 WHERE status = $1
   AND lower_reference_limit <= $2
   AND upper_reference_limit >= $2`;

/** Такой count генерирует TypeORM findAndCount при relations: { likes: true } */
const concentrationCountWithLikes = `SELECT count(DISTINCT i.indicator_id)::int AS n
  FROM biochemical_indicators i
  LEFT JOIN likes l ON l.indicator_id = i.indicator_id
 WHERE i.status = $1
   AND i.lower_reference_limit <= $2
   AND i.upper_reference_limit >= $2`;

const QUERIES: BenchmarkQuery[] = [
  {
    name: 'Количество карточек (total) при фильтре 120 ед. (нижняя граница)',
    sql: concentrationCount,
    params: ['FORMED', 120],
    countSql: concentrationCount,
    countParams: ['FORMED', 120],
  },
  {
    name: 'Количество карточек (total) при фильтре 4800 ед. (верхняя граница)',
    sql: concentrationCount,
    params: ['FORMED', 4800],
    countSql: concentrationCount,
    countParams: ['FORMED', 4800],
  },
  {
    name: 'Количество карточек (total) при фильтре 120 ед., как в findAndCount (DISTINCT + LEFT JOIN likes)',
    sql: concentrationCountWithLikes,
    params: ['FORMED', 120],
    countSql: concentrationCount,
    countParams: ['FORMED', 120],
  },
  {
    name: 'Выборка всех карточек под фильтром 120 ед. (без пагинации)',
    sql: concentrationFilter,
    params: ['FORMED', 120],
    countSql: concentrationCount,
    countParams: ['FORMED', 120],
  },
];

function collectPlanNodes(plan: Record<string, unknown>): string[] {
  const nodes: string[] = [String(plan['Node Type'])];
  const children = plan['Plans'];

  if (Array.isArray(children)) {
    for (const child of children) {
      nodes.push(...collectPlanNodes(child as Record<string, unknown>));
    }
  }

  return nodes;
}

async function measure(
  dataSource: DataSource,
  query: BenchmarkQuery,
): Promise<Measurement> {
  const explainSql = `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.sql}`;

  // Прогрев
  await dataSource.query(explainSql, query.params);

  const executionTimes: number[] = [];
  let planningTotal = 0;
  let nodes = '';

  for (let run = 0; run < RUNS; run += 1) {
    const rows: Array<Record<string, any>> = await dataSource.query(
      explainSql,
      query.params,
    );
    const root = rows[0]['QUERY PLAN'][0];

    executionTimes.push(Number(root['Execution Time']));
    planningTotal += Number(root['Planning Time']);

    const uniqueNodes = [
      ...new Set(collectPlanNodes(root.Plan as Record<string, unknown>)),
    ];
    nodes = uniqueNodes.join(' → ');
  }

  executionTimes.sort((left, right) => left - right);

  const countRows: Array<{ n: number }> = await dataSource.query(
    query.countSql,
    query.countParams,
  );

  return {
    medianMs: executionTimes[Math.floor(executionTimes.length / 2)],
    planningMs: planningTotal / RUNS,
    nodes,
    totalRows: Number(countRows[0]?.n ?? 0),
  };
}

function formatMs(value: number): string {
  return `${value.toFixed(2)} мс`;
}

async function run() {
  const dataSource = createDataSource();
  await dataSource.initialize();

  let indexesRestored = false;

  try {
    const countRows: Array<{ total: number }> = await dataSource.query(
      'SELECT count(*)::int AS total FROM biochemical_indicators',
    );
    const total = Number(countRows[0]?.total ?? 0);

    console.log(`Записей в biochemical_indicators: ${total}`);

    if (total < 10_000) {
      console.warn(
        'Мало данных для наглядного замера. Сначала выполните: npm run seed',
      );
    }

    console.log('Создаём индексы...');
    await executeSqlFile(dataSource, INDEXES_SQL_FILE);

    const withIndexes: Measurement[] = [];
    for (const query of QUERIES) {
      withIndexes.push(await measure(dataSource, query));
    }

    console.log('Удаляем индексы...');
    await executeSqlFile(dataSource, DROP_INDEXES_SQL_FILE);

    const withoutIndexes: Measurement[] = [];
    for (const query of QUERIES) {
      withoutIndexes.push(await measure(dataSource, query));
    }

    console.log('Восстанавливаем индексы...\n');
    await executeSqlFile(dataSource, INDEXES_SQL_FILE);
    indexesRestored = true;

    console.log('=== Сравнение времени выполнения запросов ===\n');

    QUERIES.forEach((query, index) => {
      const withIndex = withIndexes[index];
      const withoutIndex = withoutIndexes[index];
      const speedup =
        withoutIndex.medianMs / Math.max(withIndex.medianMs, 0.001);

      console.log(`[${index + 1}] ${query.name}`);
      console.log(`    записей под фильтром: ${withIndex.totalRows}`);
      console.log(
        `    с индексами:   ${formatMs(withIndex.medianMs)}  (план: ${withIndex.nodes})`,
      );
      console.log(
        `    без индексов:  ${formatMs(withoutIndex.medianMs)}  (план: ${withoutIndex.nodes})`,
      );
      console.log(
        `    планирование:  ${formatMs(withIndex.planningMs)} / ${formatMs(withoutIndex.planningMs)}`,
      );
      console.log(`    ускорение: x${speedup.toFixed(1)}`);
      console.log('');
    });

    console.log(
      'Индексы восстановлены. Итоговый статус: npm run indexes:status',
    );
  } finally {
    if (!indexesRestored) {
      // Если замер упал между удалением и созданием — возвращаем индексы
      try {
        await executeSqlFile(dataSource, INDEXES_SQL_FILE);
        console.log('Индексы восстановлены в finally-блоке.');
      } catch (error) {
        console.error('Не удалось восстановить индексы:', error);
      }
    }

    await dataSource.destroy();
  }
}

run().catch((error) => {
  console.error('Ошибка бенчмарка индексов:', error);
  process.exit(1);
});
