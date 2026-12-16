import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';
import { CATEGORIES } from '../src/core/constants.js';

test('applyChange: puan ekler ve toplamı günceller', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  const r = ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: 50,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'k1',
  });
  assert.equal(r.applied, true);
  assert.equal(r.amount, 50);
  const member = ctx.services.xp.getMember(gid, '1');
  assert.equal(member.points, 50);
});

test('applyChange: aynı refKey ikinci kez uygulanmaz (idempotency)', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: 50,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'dup',
  });
  const r2 = ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: 50,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'dup',
  });
  assert.equal(r2.duplicate, true);
  assert.equal(r2.applied, false);
  assert.equal(ctx.services.xp.getMember(gid, '1').points, 50);
});

test('applyChange: puan sıfırın altına inmez', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: 20,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'a',
  });
  const r = ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: -100,
    category: CATEGORIES.MANUAL_PENALTY,
    refKey: 'b',
  });
  assert.equal(r.amount, -20); // yalnızca mevcut kadar düşüldü
  assert.equal(ctx.services.xp.getMember(gid, '1').points, 0);
});

test('applyChange: aktivite kategorisi last_xp_at ve staff_since günceller', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  const now = 1700000000000;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: 10,
    category: CATEGORIES.MESSAGE,
    refKey: 'm',
    now,
  });
  const member = ctx.services.xp.getMember(gid, '1');
  assert.equal(member.last_xp_at, now);
  assert.equal(member.staff_since, now);
});

test('rebuildTotals: ledger toplamından puanları yeniden inşa eder', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: 30,
    category: CATEGORIES.MESSAGE,
    refKey: 'x',
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: 70,
    category: CATEGORIES.REGISTER,
    refKey: 'y',
  });
  // Toplamı boz
  ctx.services.db
    .prepare('UPDATE members SET points = 999 WHERE guild_id = ? AND user_id = ?')
    .run(gid, '1');
  ctx.services.xp.rebuildTotals();
  assert.equal(ctx.services.xp.getMember(gid, '1').points, 100);
});

test('categorySum: kategori ve zaman aralığına göre toplar', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: 10,
    category: CATEGORIES.VOICE,
    refKey: 'v1',
    seconds: 60,
    now: 1000,
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: '1',
    amount: 5,
    category: CATEGORIES.VOICE,
    refKey: 'v2',
    seconds: 30,
    now: 2000,
  });
  const sum = ctx.services.xp.categorySum(gid, '1', CATEGORIES.VOICE, 0, 1500);
  assert.equal(sum, 10);
});
