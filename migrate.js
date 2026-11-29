import { runInitialMigration } from './migrations/001_initial_schema.js';

export async function runMigrations() {
  return runInitialMigration();
}
