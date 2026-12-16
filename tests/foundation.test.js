import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';

test('migration 002 creates ops tables and leave reminder column', () => {
  const ctx = makeCtx();
  const db = ctx.services.db;

  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((r) => r.name);
  for (const table of [
    'seasons',
    'leaderboard_archive',
    'member_preferences',
    'team_goals',
    'correction_requests',
  ]) {
    assert.ok(tables.includes(table), `missing table: ${table}`);
  }

  const cols = db
    .prepare('PRAGMA table_info(leave_requests)')
    .all()
    .map((c) => c.name);
  assert.ok(cols.includes('reminder_sent_at'));

  const migration = db
    .prepare("SELECT 1 FROM schema_migrations WHERE version = '002_ops_extension.sql'")
    .get();
  assert.ok(migration);
});

test('new ops config defaults are present in base context', () => {
  const ctx = makeCtx();
  assert.equal(ctx.config.roles.requirePromotionApproval, false);
  assert.equal(ctx.config.channels.digestLog, '');
  assert.equal(ctx.config.leave.yearlyQuotaDays, 0);
  assert.deepEqual(ctx.config.events.recurring, []);
  assert.equal(ctx.config.digest.enabled, true);
  assert.equal(ctx.config.retention.enabled, true);
});
