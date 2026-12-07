import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { DataSource } from 'typeorm';

export const INDEXES_SQL_FILE = 'database/indexes.sql';
export const DROP_INDEXES_SQL_FILE = 'database/indexes-drop.sql';

export function readSqlFile(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8');
}

/** Выполняет SQL-файл (pg поддерживает несколько команд в одном запросе). */
export async function executeSqlFile(
  dataSource: DataSource,
  relativePath: string,
): Promise<void> {
  await dataSource.query(readSqlFile(relativePath));
}
