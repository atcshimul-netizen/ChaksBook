import { runInitialMigration } from './migrations/001_initial_schema.js';
import { runUserSessionsMigration } from './migrations/002_user_sessions.js';

export async function runMigrations() {
  const results = [];
  results.push(await runInitialMigration());
  results.push(await runUserSessionsMigration());
  return results;
}
