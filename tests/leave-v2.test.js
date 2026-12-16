import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedText } from './helpers.js';
import { PermissionError, ValidationError } from '../src/core/errors.js';
import * as leaveCmd from '../src/commands/izin.js';

const DAY = 86400000;

test('leave: yıllık kota aşımı reddedilir ve kota durumu döner', () => {
  const now = Date.now();
  const ctx = makeCtx({ leave: { yearlyQuotaDays: 3 } });
  const gid = ctx.config.guild.id;

  const req = ctx.services.leave.request(gid, 'u1', now + DAY, now + 3 * DAY, 'ilk', now);
  assert.ok(req.id);
  let quota = ctx.services.leave.quotaStatus(gid, 'u1', now);
  assert.equal(quota.quota, 3);
  assert.equal(quota.used, 2);
  assert.equal(quota.remaining, 1);

  assert.throws(
    () => ctx.services.leave.request(gid, 'u1', now + 5 * DAY, now + 7 * DAY, 'ikinci', now),
    ValidationError,
  );
  quota = ctx.services.leave.quotaStatus(gid, 'u1', now);
  assert.equal(quota.used, 2);
});

test('leave: bitiş hatırlatıcı bir kez DM gönderir ve tercihe uyar', async () => {
  const now = 1700000000000;
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  const req = ctx.services.leave.request(gid, 'u1', now + DAY, now + 2 * DAY, 'x', now);
  await ctx.services.leave.approve(gid, req.id, 'admin1');

  // Aktivasyon + 24 saat içinde bitiş hatırlatıcısı.
  const first = await ctx.services.leave.runTick(gid, now + DAY + 1000);
  assert.equal(first.activated, 1);
  assert.equal(first.reminded, 1);
  assert.equal(ctx.services.discord.state.dms.length, 1);
  assert.equal(ctx.services.discord.state.dms[0].userId, 'u1');
  assert.match(ctx.services.discord.state.dms[0].content, /sona eriyor/i);

  const second = await ctx.services.leave.runTick(gid, now + DAY + 2000);
  assert.equal(second.reminded, 0);
  assert.equal(ctx.services.discord.state.dms.length, 1);

  // Tercih kapalıysa DM gönderilmez.
  const ctx2 = makeCtx();
  const gid2 = ctx2.config.guild.id;
  ctx2.services.preferences.set(gid2, 'u2', { leaveReminders: false }, now);
  const req2 = ctx2.services.leave.request(gid2, 'u2', now + DAY, now + 2 * DAY, 'y', now);
  await ctx2.services.leave.approve(gid2, req2.id, 'admin1');
  const res2 = await ctx2.services.leave.runTick(gid2, now + DAY + 1000);
  assert.equal(res2.reminded, 1);
  assert.equal(ctx2.services.discord.state.dms.length, 0);
});

test('command /izin rapor: yöneticiye izin raporu, yetkisize red', async () => {
  const now = Date.now();
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.leave.request(gid, 'u1', now + DAY, now + 3 * DAY, 'sınav', now);

  const denied = makeInteraction({ userId: 'u1', options: { subcommand: 'rapor' } });
  await assert.rejects(
    () => leaveCmd.execute(denied, ctx),
    (err) => err instanceof PermissionError,
  );

  ctx.services.discord.state.manager.add('manager1');
  const interaction = makeInteraction({ userId: 'manager1', options: { subcommand: 'rapor' } });
  await leaveCmd.execute(interaction, ctx);
  const text = embedText(interaction.calls.replies[0]);
  assert.match(text, /İzin Raporu/);
  assert.match(text, /<@u1>/);
  assert.match(text, /Beklemede/);
});
