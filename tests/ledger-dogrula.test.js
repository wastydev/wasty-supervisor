import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError } from '../src/core/errors.js';
import * as ledgerCmd from '../src/commands/ledger-dogrula.js';

test('command /ledger-dogrula: yetkisiz kullanıcı reddedilir', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction();
  await assert.rejects(
    () => ledgerCmd.execute(interaction, ctx),
    (err) => err instanceof PermissionError,
  );
});

test('command /ledger-dogrula: tutarlı ledger için başarı döner', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const interaction = makeInteraction({ userId: 'admin1' });
  await ledgerCmd.execute(interaction, ctx);
  const embed = embedOf(interaction.calls.edits[0]);
  assert.match(embed.title, /Tutarlı/);
  assert.match(embedText(interaction.calls.edits[0]), /uyumlu/);
});

test('command /ledger-dogrula: uyumsuzluğu raporlar ve duzelt ile onarır', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 30,
    category: 'manual_bonus',
    refKey: 'l1',
  });
  ctx.services.db
    .prepare('UPDATE members SET points = 999 WHERE guild_id = ? AND user_id = ?')
    .run(gid, 'u1');

  const report = makeInteraction({ userId: 'admin1' });
  await ledgerCmd.execute(report, ctx);
  const reportEmbed = embedOf(report.calls.edits[0]);
  assert.match(reportEmbed.title, /Uyumsuzlu/);
  const reportText = embedText(report.calls.edits[0]);
  assert.match(reportText, /999/);
  assert.match(reportText, /30/);
  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 999);

  const fix = makeInteraction({
    userId: 'admin1',
    options: { booleans: { duzelt: true } },
  });
  await ledgerCmd.execute(fix, ctx);
  assert.match(embedText(fix.calls.edits[0]), /düzeltildi/i);
  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 30);
  const audit = ctx.services.db
    .prepare("SELECT * FROM audit_log WHERE type = 'ledger_repair'")
    .get();
  assert.ok(audit);
});
