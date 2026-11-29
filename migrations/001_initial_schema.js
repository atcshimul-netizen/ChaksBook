import { getDatabasePool } from '../db.js';

const INITIAL_SCHEMA_VERSION = '001_initial_schema';

export async function runInitialMigration() {
  const pool = getDatabasePool();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(100) NOT NULL PRIMARY KEY,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [rows] = await pool.execute(
    'SELECT version FROM schema_migrations WHERE version = ? LIMIT 1',
    [INITIAL_SCHEMA_VERSION]
  );

  if (rows.length > 0) {
    return { applied: false, version: INITIAL_SCHEMA_VERSION };
  }

  const { readFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const { dirname, resolve } = await import('node:path');
  const migrationDirectory = dirname(fileURLToPath(import.meta.url));
  const sql = await readFile(resolve(migrationDirectory, '001_initial_schema.sql'), 'utf8');
  const statements = sql
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement && !statement.startsWith('--'));

  const connection = await pool.getConnection();
  try {
    for (const statement of statements) {
      await connection.query(statement);
    }
    await connection.execute(
      'INSERT INTO schema_migrations (version) VALUES (?)',
      [INITIAL_SCHEMA_VERSION]
    );
  } finally {
    connection.release();
  }

  return { applied: true, version: INITIAL_SCHEMA_VERSION };
}
