import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';
import { hashString, pickTemplates } from '../src/services/questService.js';
import { dateKey, addDays } from '../src/core/time.js';
import { CATEGORIES } from '../src/core/constants.js';

const questConfig = {
  quests: {
    enabled: true,
    dailyCount: 1,
    weeklyCount: 1,
    dailyCompletionBonus: 10,
    streak: { shieldEvery: 7, maxShields: 2 },
    templates: {
      daily: [{ key: 'p100', label: '100 puan', metric: 'points', target: 100, rewardPoints: 15 }],
      weekly: [{ key: 'p300', label: '300 puan', metric: 'points', target: 300, rewardPoints: 60 }],
    },
  },
};

test('hashString: deterministik ve farklı girdiler farklı sonuç', () => {
  assert.equal(hashString('abc'), hashString('abc'));
  assert.notEqual(hashString('abc'), hashString('abd'));
});

test('pickTemplates: deterministik ve istenen adette seçer', () => {
  const pool = ['a', 'b', 'c', 'd'];
  const first = pickTemplates(pool, 2, 42);
  const second = pickTemplates(pool, 2, 42);
  assert.deepEqual(first, second);
  assert.equal(first.length, 2);
});

test('quest: görev tamamlanınca ödül + seri verilir', () => {
  const ctx = makeCtx(questConfig);
  const gid = ctx.config.guild.id;
  const now = Date.now();

  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 100,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'p',
    now,
  });

  ctx.services.quest.evaluate(gid, 'u1', now);

  const member = ctx.services.xp.getMember(gid, 'u1');
  // 100 (manuel) + 15 (görev) + 10 (seri bonusu)
  assert.equal(member.points, 125);

  const streak = ctx.services.quest.getStreak(gid, 'u1');
  assert.equal(streak.current, 1);
  assert.equal(streak.best, 1);
});

test('quest: aynı gün içinde ödül tekrarlanmaz', () => {
  const ctx = makeCtx(questConfig);
  const gid = ctx.config.guild.id;
  const now = Date.now();

  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 100,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'p',
    now,
  });
  ctx.services.quest.evaluate(gid, 'u1', now);
  ctx.services.quest.evaluate(gid, 'u1', now);

  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 125);
  assert.equal(ctx.services.quest.getStreak(gid, 'u1').current, 1);
});

test('quest: seri kilometre taşında kalkan kazanılır', () => {
  const ctx = makeCtx(questConfig);
  const gid = ctx.config.guild.id;
  const tz = ctx.config.timezone;
  const now = Date.now();
  const today = dateKey(now, tz);
  const yesterday = addDays(today, -1);

  // 6 günlük seri + dün tamamlanmış
  ctx.services.db
    .prepare(
      'INSERT INTO streaks (guild_id, user_id, current, best, shields, last_completed_date, updated_at) VALUES (?, ?, 6, 6, 0, ?, ?)',
    )
    .run(gid, 'u1', yesterday, now);

  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 100,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'p',
    now,
  });
  ctx.services.quest.evaluate(gid, 'u1', now);

  const streak = ctx.services.quest.getStreak(gid, 'u1');
  assert.equal(streak.current, 7);
  assert.equal(streak.shields, 1); // 7. günde kalkan
});
