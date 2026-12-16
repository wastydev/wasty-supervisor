import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';
import { computeTargetRankIndex } from '../src/services/rankService.js';
import { CATEGORIES } from '../src/core/constants.js';

const ranks = [
  { key: 'a', minPoints: 0 },
  { key: 'b', minPoints: 100 },
  { key: 'c', minPoints: 300 },
];

test('computeTargetRankIndex: puanı karşılayan en yüksek rütbe', () => {
  assert.equal(computeTargetRankIndex(ranks, 0), 0);
  assert.equal(computeTargetRankIndex(ranks, 99), 0);
  assert.equal(computeTargetRankIndex(ranks, 100), 1);
  assert.equal(computeTargetRankIndex(ranks, 500), 2);
});

test('sync: eşik geçilince rol verilir ve eskiler alınır', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 150,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'p',
  });

  await ctx.services.rank.sync(gid, 'u1');

  const member = ctx.services.xp.getMember(gid, 'u1');
  assert.equal(member.rank_index, 1); // "mid" (100 puan)

  const roles = ctx.services.discord.state.roles.get('u1');
  assert.ok(roles.has('222222222222222222'));
  assert.ok(!roles.has('111111111111111111'));

  const promo = ctx.services.db
    .prepare('SELECT * FROM promotions WHERE guild_id = ? AND user_id = ?')
    .get(gid, 'u1');
  assert.equal(promo.status, 'applied');
  assert.equal(promo.rank_key, 'mid');
});

test('sync: terfi bekletmesi aktifken yükselme yapılmaz', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 150,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'p',
  });
  const future = Date.now() + 86400000;
  ctx.services.db
    .prepare('UPDATE members SET promotion_hold_until = ? WHERE guild_id = ? AND user_id = ?')
    .run(future, gid, 'u1');

  await ctx.services.rank.sync(gid, 'u1');
  assert.equal(ctx.services.xp.getMember(gid, 'u1').rank_index, -1);
});

test('demote: bir kademe düşürür ve bekletme uygular', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 150,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'p',
  });
  await ctx.services.rank.sync(gid, 'u1');
  assert.equal(ctx.services.xp.getMember(gid, 'u1').rank_index, 1);

  const now = Date.now();
  await ctx.services.rank.demote(gid, 'u1', { now });
  const member = ctx.services.xp.getMember(gid, 'u1');
  assert.equal(member.rank_index, 0);
  assert.ok(member.promotion_hold_until > now);
});
