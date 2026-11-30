import { runInitialMigration } from './migrations/001_initial_schema.js';
import { runUserSessionsMigration } from './migrations/002_user_sessions.js';
import { runMemberProfilesMigration } from './migrations/003_member_profiles.js';

export async function runMigrations() {
  const results = [];
  results.push(await runInitialMigration());
  results.push(await runUserSessionsMigration());
  results.push(await runMemberProfilesMigration());
  return results;
}
