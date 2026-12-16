import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError, ValidationError } from '../src/core/errors.js';
import * as teamCmd from '../src/commands/takim-gorevi.js';

test('command /takim-gorevi: yetkisiz başlatma reddedilir', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction({ options: { subcommand: 'baslat' } });
  await assert.rejects(
    () => teamCmd.execute(interaction, ctx),
    (err) => err instanceof PermissionError,
  );
});

test('command /takim-gorevi: başlat + durum akışı', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const gid = ctx.config.guild.id;

  const emptyStatus = makeInteraction({ userId: 'u1', options: { subcommand: 'durum' } });
  await teamCmd.execute(emptyStatus, ctx);
  assert.match(embedText(emptyStatus.calls.replies[0]), /aktif takım hedefi yok/i);

  const start = makeInteraction({
    userId: 'admin1',
    options: {
      subcommand: 'baslat',
      strings: { metrik: 'messages' },
      integers: { hedef: 3, odul: 50 },
    },
  });
  await teamCmd.execute(start, ctx);
  assert.equal(start.calls.defers.length, 1);
  const startEmbed = embedOf(start.calls.edits[0]);
  assert.match(startEmbed.title, /Takım Hedefi/);
  assert.ok(startEmbed.footer.text.endsWith('Supervisor'));

  const row = ctx.services.db.prepare('SELECT * FROM team_goals WHERE guild_id = ?').get(gid);
  assert.equal(row.metric, 'messages');
  assert.equal(row.target, 3);
  assert.equal(row.reward_points, 50);

  const duplicate = makeInteraction({
    userId: 'admin1',
    options: {
      subcommand: 'baslat',
      strings: { metrik: 'messages' },
      integers: { hedef: 3, odul: 50 },
    },
  });
  await assert.rejects(
    () => teamCmd.execute(duplicate, ctx),
    (err) => err instanceof ValidationError,
  );

  ctx.services.discord.state.staff.add('s1');
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 's1',
    amount: 1,
    category: 'message',
    refKey: 'tm1',
  });

  const status = makeInteraction({ userId: 'u1', options: { subcommand: 'durum' } });
  await teamCmd.execute(status, ctx);
  const statusText = embedText(status.calls.replies[0]);
  assert.match(statusText, /Mesaj/);
  assert.match(statusText, /1 \/ 3/);
  assert.match(statusText, /▰▰▰▱▱▱▱▱▱▱/);
});

test('teamGoal: hedef tamamlanınca tüm yetkililere ödül idempotent verilir', async () => {
  const now = Date.now();
  const ctx = makeCtx({ channels: { digestLog: 'digest-chan' } });
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('s1');
  ctx.services.discord.state.staff.add('s2');

  ctx.services.teamGoal.start({
    metric: 'messages',
    target: 2,
    rewardPoints: 50,
    createdBy: 'admin1',
    now,
  });

  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 's1',
    amount: 1,
    category: 'message',
    refKey: 'g1',
    now,
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 's2',
    amount: 1,
    category: 'message',
    refKey: 'g2',
    now,
  });

  // Aktivite akışı takım hedefini değerlendirir.
  await ctx.services.activity.handle(gid, 's2', now);

  assert.equal(ctx.services.xp.getMember(gid, 's1').points, 51);
  assert.equal(ctx.services.xp.getMember(gid, 's2').points, 51);
  const goal = ctx.services.db.prepare('SELECT * FROM team_goals WHERE guild_id = ?').get(gid);
  assert.ok(goal.completed_at);
  const rewards = ctx.services.db
    .prepare("SELECT COUNT(*) AS count FROM xp_ledger WHERE category = 'team_goal'")
    .get().count;
  assert.equal(rewards, 2);

  const again = await ctx.services.teamGoal.evaluate(now);
  assert.equal(again.completed, false);
  assert.equal(ctx.services.xp.getMember(gid, 's1').points, 51);
  assert.equal(ctx.services.discord.state.messages.length, 1);
  assert.equal(ctx.services.discord.state.messages[0].channelId, 'digest-chan');
});
