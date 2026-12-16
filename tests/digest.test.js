import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, embedOf, embedText } from './helpers.js';
import { weekStartMs } from '../src/core/time.js';

test('digest: haftalık özet verisini ve embed metnini üretir', async () => {
  const ctx = makeCtx({ channels: { digestLog: 'digest-chan' } });
  const gid = ctx.config.guild.id;
  // Özet Pazartesi sabahı tamamlanan geçen hafta için üretilir.
  const end = weekStartMs(Date.now(), ctx.config.timezone);
  const now = end + 1000;
  const inWeek = end - 3 * 86400000;
  ctx.services.discord.state.staff.add('s1');
  ctx.services.discord.state.staff.add('s2');

  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 's1',
    amount: 200,
    category: 'message',
    refKey: 'd1',
    now: inWeek,
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 's2',
    amount: 50,
    category: 'message',
    refKey: 'd2',
    now: inWeek,
  });

  ctx.services.db
    .prepare(
      `INSERT INTO promotions (guild_id, user_id, rank_key, from_key, status, created_at, applied_at)
       VALUES (?, 's1', 'mid', 'base', 'applied', ?, ?)`,
    )
    .run(gid, inWeek - 1000, inWeek);
  ctx.services.db
    .prepare(
      `INSERT INTO promotions (guild_id, user_id, rank_key, from_key, status, created_at)
       VALUES (?, 's2', 'senior', 'mid', 'pending', ?)`,
    )
    .run(gid, now);
  ctx.services.db
    .prepare(
      `INSERT INTO quest_completions (guild_id, user_id, period, period_key, template_key, reward_points, created_at)
       VALUES (?, 's1', 'daily', '2026-12-17', 'msg20', 15, ?)`,
    )
    .run(gid, inWeek);

  const data = await ctx.services.digest.buildWeekly(gid, now);
  assert.equal(data.top[0].userId, 's1');
  assert.equal(data.top[0].total, 200);
  assert.equal(data.top[1].userId, 's2');
  assert.equal(
    data.belowMinimum.some((r) => r.userId === 's2'),
    true,
  );
  assert.equal(data.pendingPromotions, 1);
  assert.equal(data.appliedPromotions, 1);
  assert.equal(data.questCompletions, 1);

  const embed = ctx.services.digest.renderEmbed(data);
  const text = embedText({ embeds: [embed] });
  assert.match(text, /Haftalık Denetim Özeti/);
  assert.match(text, /<@s1>/);
  assert.match(text, /200/);
  assert.match(text, /Onay\/bekleyen: \*\*1\*\*/);
  assert.match(text, /Tamamlanan: \*\*1\*\*/);
  assert.ok(embedOf({ embeds: [embed] }).footer.text.endsWith('• Supervisor'));

  await ctx.services.digest.run(gid, now);
  assert.equal(ctx.services.discord.state.messages.length, 1);
  assert.equal(ctx.services.discord.state.messages[0].channelId, 'digest-chan');
});

test('digest: boş hafta güvenli mesaj üretir', async () => {
  const ctx = makeCtx({ channels: { weeklyLog: 'weekly-chan' } });
  const gid = ctx.config.guild.id;
  const data = await ctx.services.digest.buildWeekly(gid, Date.now());
  assert.equal(data.top.length, 0);
  const text = embedText({ embeds: [ctx.services.digest.renderEmbed(data)] });
  assert.match(text, /puan kazanan olmadı/);

  await ctx.services.digest.run(gid, Date.now());
  assert.equal(ctx.services.discord.state.messages[0].channelId, 'weekly-chan');
});
