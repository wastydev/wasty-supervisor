import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';
import { CATEGORIES } from '../src/core/constants.js';

test('breakdown: kategori kırılımı doğru toplanır', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  const now = 1700000000000;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 10,
    category: CATEGORIES.VOICE,
    refKey: 'v',
    seconds: 60,
    now,
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 3,
    category: CATEGORIES.MESSAGE,
    refKey: 'm',
    now,
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: -2,
    category: CATEGORIES.INVITE_REVERSAL,
    refKey: 'i',
    now,
  });

  const bd = ctx.services.stats.breakdown(gid, 'u1', now, now + 1000);
  assert.equal(bd.voice, 10);
  assert.equal(bd.message, 3);
  assert.equal(bd.invite, -2);
  assert.equal(bd.total, 11);
});

test('voiceSeconds / messageCount / registerCount', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  const now = 1700000000000;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 1,
    category: CATEGORIES.VOICE,
    refKey: 'v',
    seconds: 60,
    now,
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 1,
    category: CATEGORIES.MESSAGE,
    refKey: 'm1',
    now,
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 1,
    category: CATEGORIES.MESSAGE,
    refKey: 'm2',
    now,
  });
  ctx.services.discord.state.staff.add('u1');
  ctx.services.registration.recordExternal({
    staffId: 'u1',
    memberId: 'u2',
    externalId: 'e1',
    now,
  });

  assert.equal(ctx.services.stats.voiceSeconds(gid, 'u1'), 60);
  assert.equal(ctx.services.stats.messageCount(gid, 'u1'), 2);
  assert.equal(ctx.services.stats.registerCount(gid, 'u1'), 1);
});

test('getLeaderboard: genel sıralama puana göre', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'a',
    amount: 50,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'a',
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'b',
    amount: 100,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'b',
  });

  const rows = ctx.services.stats.getLeaderboard(gid, 'genel');
  assert.equal(rows[0].user_id, 'b');
  assert.equal(rows[1].user_id, 'a');
});

test('getLeaderboard: staffUserIds filtresi uygulanır', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'a',
    amount: 50,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'a',
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'b',
    amount: 100,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'b',
  });

  const rows = ctx.services.stats.getLeaderboard(gid, 'genel', { staffUserIds: new Set(['a']) });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, 'a');
});

test('getPosition: kullanıcı sırasını döner', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'a',
    amount: 50,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'a',
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'b',
    amount: 100,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'b',
  });

  assert.equal(ctx.services.stats.getPosition(gid, 'b', 'genel'), 1);
  assert.equal(ctx.services.stats.getPosition(gid, 'a', 'genel'), 2);
});
