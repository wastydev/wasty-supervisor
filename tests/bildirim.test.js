import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import * as notifyCmd from '../src/commands/bildirim.js';

test('preferences: varsayılanlar ve güncelleme', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  assert.deepEqual(ctx.services.preferences.get(gid, 'u1'), {
    inactivityDm: true,
    leaveReminders: true,
  });
  const updated = ctx.services.preferences.set(gid, 'u1', { inactivityDm: false });
  assert.equal(updated.inactivityDm, false);
  assert.equal(updated.leaveReminders, true);
  assert.equal(ctx.services.preferences.shouldNotify(gid, 'u1', 'inactivity'), false);
  assert.equal(ctx.services.preferences.shouldNotify(gid, 'u1', 'leave'), true);
});

test('command /bildirim: durum gösterir, ayarla tercihi değiştirir', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;

  const status = makeInteraction({ userId: 'u1', options: { subcommand: 'durum' } });
  await notifyCmd.execute(status, ctx);
  const text = embedText(status.calls.replies[0]);
  assert.match(text, /Pasiflik DM/);
  assert.match(text, /İzin Hatırlatıcı/);
  assert.match(text, /\*\*Açık\*\*/);
  assert.ok(embedOf(status.calls.replies[0]).footer.text.endsWith('Supervisor'));

  const set = makeInteraction({
    userId: 'u1',
    options: { subcommand: 'ayarla', booleans: { pasiflik: false } },
  });
  await notifyCmd.execute(set, ctx);
  assert.match(embedText(set.calls.replies[0]), /güncellendi/i);
  assert.equal(ctx.services.preferences.get(gid, 'u1').inactivityDm, false);
  assert.equal(ctx.services.preferences.get(gid, 'u1').leaveReminders, true);
});

test('pasiflik radarı: bildirim tercihi kapalıysa DM gönderilmez', async () => {
  const now = 1700000000000;
  const old = now - 5 * 86400000;
  const ctx = makeCtx({
    inactivity: {
      enabled: true,
      mode: 'warn',
      warnAfterDays: 3,
      criticalAfterDays: 7,
      staffTenureDays: 0,
    },
  });
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('u1');
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 1,
    category: 'manual_bonus',
    refKey: 'inc-1',
    now: old,
  });
  ctx.services.db
    .prepare(
      'UPDATE members SET last_xp_at = ?, staff_since = ? WHERE guild_id = ? AND user_id = ?',
    )
    .run(old, old, gid, 'u1');
  ctx.services.preferences.set(gid, 'u1', { inactivityDm: false }, now);

  const res = await ctx.services.inactivity.runDaily(gid, now);
  assert.equal(res.actions.length, 1);
  assert.equal(ctx.services.discord.state.dms.length, 0);

  const ctx2 = makeCtx({
    inactivity: {
      enabled: true,
      mode: 'warn',
      warnAfterDays: 3,
      criticalAfterDays: 7,
      staffTenureDays: 0,
    },
  });
  const gid2 = ctx2.config.guild.id;
  ctx2.services.discord.state.staff.add('u2');
  ctx2.services.xp.applyChange({
    guildId: gid2,
    userId: 'u2',
    amount: 1,
    category: 'manual_bonus',
    refKey: 'inc-2',
    now: old,
  });
  ctx2.services.db
    .prepare(
      'UPDATE members SET last_xp_at = ?, staff_since = ? WHERE guild_id = ? AND user_id = ?',
    )
    .run(old, old, gid2, 'u2');
  const res2 = await ctx2.services.inactivity.runDaily(gid2, now);
  assert.equal(res2.actions.length, 1);
  assert.equal(ctx2.services.discord.state.dms.length, 1);
});
