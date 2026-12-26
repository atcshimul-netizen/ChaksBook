import { getDatabasePool } from '../db.js';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const VERSION = '004_member_suspension_expiry';

export async function runMemberSuspensionExpiryMigration() {
  const pool = getDatabasePool();
  const [rows] = await pool.execute('SELECT version FROM schema_migrations WHERE version = ? LIMIT 1', [VERSION]);
  if (rows.length) return { applied: false, version: VERSION };
  const directory = dirname(fileURLToPath(import.meta.url));
  const sql = await readFile(resolve(directory, '004_member_suspension_expiry.sql'), 'utf8');
  const statements = sql.replace(/^\s*--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
  const connection = await pool.getConnection();
  try {
    for (const statement of statements) await connection.query(statement);
    await connection.execute('INSERT INTO schema_migrations (version) VALUES (?)', [VERSION]);
  } finally { connection.release(); }
  return { applied: true, version: VERSION };
}
