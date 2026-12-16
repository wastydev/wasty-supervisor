import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError, ValidationError } from '../src/core/errors.js';
import * as seasonCmd from '../src/commands/sezon.js';

function seed(ctx) {
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('s1');
  ctx.services.discord.state.staff.add('s2');
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 's1',
    amount: 300,
    category: 'manual_bonus',
    refKey: 's1',
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 's2',
    amount: 100,
    category: 'manual_bonus',
    refKey: 's2',
  });
}

test('command /sezon: yetkisiz kapatma reddedilir', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction({ options: { subcommand: 'kapat' } });
  await assert.rejects(
    () => seasonCmd.execute(interaction, ctx),
    (err) => err instanceof PermissionError,
  );
});

test('command /sezon: kapat sezonu arşivler ve sıralamayı gösterir', async () => {
  const ctx = makeCtx();
  seed(ctx);
  ctx.services.discord.state.admin.add('admin1');
  const gid = ctx.config.guild.id;

  const interaction = makeInteraction({
    userId: 'admin1',
    options: { subcommand: 'kapat', strings: { etiket: '2026-Aralik' } },
  });
  await seasonCmd.execute(interaction, ctx);

  assert.equal(interaction.calls.defers.length, 1);
  assert.equal(interaction.calls.edits.length, 1);
  const embed = embedOf(interaction.calls.edits[0]);
  assert.ok(embed.footer.text.endsWith('Supervisor'));
  const text = embedText(interaction.calls.edits[0]);
  assert.match(text, /Arşivlendi/);
  assert.match(text, /<@s1>/);
  assert.match(text, /300/);

  const season = ctx.services.db
    .prepare('SELECT * FROM seasons WHERE guild_id = ? AND label = ?')
    .get(gid, '2026-Aralik');
  assert.ok(season);
  const rows = ctx.services.db
    .prepare('SELECT * FROM leaderboard_archive WHERE season_id = ? ORDER BY rank ASC')
    .all(season.id);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].user_id, 's1');
  assert.equal(rows[0].rank, 1);
  assert.equal(rows[0].points, 300);
  assert.ok(ctx.services.db.prepare("SELECT 1 FROM audit_log WHERE type = 'season_closed'").get());

  const duplicate = makeInteraction({
    userId: 'admin1',
    options: { subcommand: 'kapat', strings: { etiket: '2026-Aralik' } },
  });
  await assert.rejects(
    () => seasonCmd.execute(duplicate, ctx),
    (err) => err instanceof ValidationError,
  );
});

test('command /sezon: goster ve liste arşivlenmiş sezonları döner', async () => {
  const ctx = makeCtx();
  seed(ctx);
  ctx.services.discord.state.admin.add('admin1');

  const before = makeInteraction({ options: { subcommand: 'goster' } });
  await seasonCmd.execute(before, ctx);
  assert.match(embedText(before.calls.replies[0]), /Sezon Bulunamadı/);

  const close = makeInteraction({
    userId: 'admin1',
    options: { subcommand: 'kapat', strings: { etiket: 'Sezon-1' } },
  });
  await seasonCmd.execute(close, ctx);

  const show = makeInteraction({ userId: 'u1', options: { subcommand: 'goster' } });
  await seasonCmd.execute(show, ctx);
  const showText = embedText(show.calls.replies[0]);
  assert.match(showText, /Sezon-1/);
  assert.match(showText, /s1/);
  assert.match(showText, /300/);

  const list = makeInteraction({ userId: 'u1', options: { subcommand: 'liste' } });
  await seasonCmd.execute(list, ctx);
  assert.match(embedText(list.calls.replies[0]), /Sezon-1/);
});
