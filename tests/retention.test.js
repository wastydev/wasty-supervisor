import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';

const DAY = 86400000;

test('retention: eski kapanmış segment, işlenmiş staging ve eski audit temizlenir', async () => {
  const now = 1800000000000;
  const ctx = makeCtx({
    retention: {
      enabled: true,
      voiceSegmentsDays: 30,
      processedRegistrationsDays: 10,
      auditLogDays: 60,
    },
  });
  const gid = ctx.config.guild.id;
  const db = ctx.services.db;

  const insertVoice = db.prepare(
    `INSERT INTO voice_segments
       (guild_id, user_id, channel_id, started_at, last_tick_at, closed, created_at, updated_at)
     VALUES (?, ?, 'c1', ?, ?, ?, ?, ?)`,
  );
  insertVoice.run(gid, 'u1', now - 40 * DAY, now - 40 * DAY, 1, now - 40 * DAY, now - 40 * DAY);
  insertVoice.run(gid, 'u1', now - 5 * DAY, now - 5 * DAY, 1, now - 5 * DAY, now - 5 * DAY);
  insertVoice.run(gid, 'u1', now - 40 * DAY, now - 40 * DAY, 0, now - 40 * DAY, now - 40 * DAY);

  const insertExt = db.prepare(
    `INSERT INTO external_registrations
       (guild_id, staff_id, member_id, external_id, processed, created_at)
     VALUES (?, 's1', 'm1', ?, ?, ?)`,
  );
  insertExt.run(gid, 'old-done', 1, now - 20 * DAY);
  insertExt.run(gid, 'new-done', 1, now - 2 * DAY);
  insertExt.run(gid, 'old-pending', 0, now - 20 * DAY);

  ctx.services.audit.log({ guildId: gid, type: 'old_event', now: now - 90 * DAY });
  ctx.services.audit.log({ guildId: gid, type: 'new_event', now: now - 5 * DAY });

  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 10,
    category: 'manual_bonus',
    refKey: 'old-ledger',
    now: now - 400 * DAY,
  });

  const result = await ctx.services.retention.run(gid, now);
  assert.deepEqual(result, { voiceSegments: 1, externalRegistrations: 1, auditLog: 1 });

  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM voice_segments').get().c, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM external_registrations').get().c, 2);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE type = 'old_event'").get().c,
    0,
  );
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM audit_log').get().c, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM xp_ledger').get().c, 1);
});

test('retention: auditLogDays 0 iken audit temizlenmez, kapalıyken no-op', async () => {
  const now = 1800000000000;
  const ctx = makeCtx({ retention: { auditLogDays: 0 } });
  const gid = ctx.config.guild.id;
  ctx.services.audit.log({ guildId: gid, type: 'very_old', now: now - 500 * DAY });
  await ctx.services.retention.run(gid, now);
  assert.equal(ctx.services.db.prepare('SELECT COUNT(*) AS c FROM audit_log').get().c, 1);

  const off = makeCtx({ retention: { enabled: false } });
  const result = await off.services.retention.run(off.config.guild.id, now);
  assert.equal(result, null);
});
