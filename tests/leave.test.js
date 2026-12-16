import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';
import { ValidationError } from '../src/core/errors.js';

const NOW = 1700000000000;
const DAY = 86400000;

test('leave: geçmiş başlangıç reddedilir', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  assert.throws(
    () => ctx.services.leave.request(gid, 'u1', NOW - DAY, NOW + DAY, 'x', NOW),
    ValidationError,
  );
});

test('leave: süre sınırı aşımı reddedilir', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  assert.throws(
    () => ctx.services.leave.request(gid, 'u1', NOW + DAY, NOW + 30 * DAY, 'x', NOW),
    ValidationError,
  );
});

test('leave: çakışan talep reddedilir', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.leave.request(gid, 'u1', NOW + DAY, NOW + 3 * DAY, 'x', NOW);
  assert.throws(
    () => ctx.services.leave.request(gid, 'u1', NOW + 2 * DAY, NOW + 4 * DAY, 'y', NOW),
    ValidationError,
  );
});

test('leave: onay + aktivasyon + sonlandırma akışı rol yönetir', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  const req = ctx.services.leave.request(gid, 'u1', NOW + DAY, NOW + 3 * DAY, 'sınav', NOW);

  await ctx.services.leave.approve(gid, req.id, 'admin1');
  assert.equal(ctx.services.leave.get(gid, req.id).status, 'approved');

  // Başlangıçta aktive olur ve rol verir.
  await ctx.services.leave.runTick(gid, NOW + DAY + 1000);
  let r = ctx.services.leave.get(gid, req.id);
  assert.equal(r.status, 'active');
  assert.equal(r.role_applied, 1);
  assert.ok(ctx.services.discord.state.roles.get('u1').has('444444444444444444'));

  // Aktifken izinli sayılır.
  assert.equal(ctx.services.leave.isOnLeave(gid, 'u1', NOW + DAY + 1000), true);

  // Bitişte sonlandırılır ve rol alınır.
  await ctx.services.leave.runTick(gid, NOW + 3 * DAY + 1000);
  r = ctx.services.leave.get(gid, req.id);
  assert.equal(r.status, 'expired');
  assert.ok(!ctx.services.discord.state.roles.get('u1').has('444444444444444444'));
});

test('leave: iptal aktif izni sonlandırır', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  const req = ctx.services.leave.request(gid, 'u1', NOW + DAY, NOW + 3 * DAY, 'x', NOW);
  await ctx.services.leave.approve(gid, req.id, 'admin1');
  await ctx.services.leave.runTick(gid, NOW + DAY + 1000);

  await ctx.services.leave.cancel(gid, req.id, 'u1', NOW + DAY + 2000);
  const r = ctx.services.leave.get(gid, req.id);
  assert.equal(r.status, 'cancelled');
  assert.ok(!ctx.services.discord.state.roles.get('u1').has('444444444444444444'));
});
