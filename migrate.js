import { runInitialMigration } from './migrations/001_initial_schema.js';
import { runUserSessionsMigration } from './migrations/002_user_sessions.js';
import { runMemberProfilesMigration } from './migrations/003_member_profiles.js';
import { runMemberSuspensionExpiryMigration } from './migrations/004_member_suspension_expiry.js';
import { runGroupIdentityMigration } from './migrations/005_group_identity.js';
import { runTeaReactionMigration } from './migrations/006_tea_reaction.js';
import { runMemberMentionsMigration } from './migrations/007_member_mentions.js';

export async function runMigrations() {
  const results = [];
  results.push(await runInitialMigration());
  results.push(await runUserSessionsMigration());
  results.push(await runMemberProfilesMigration());
  results.push(await runMemberSuspensionExpiryMigration());
  results.push(await runGroupIdentityMigration());
  results.push(await runTeaReactionMigration());
  results.push(await runMemberMentionsMigration());
  return results;
}
