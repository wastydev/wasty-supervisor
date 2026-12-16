import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError, ValidationError } from '../src/core/errors.js';
import * as reversalCmd from '../src/commands/puan-geri-al.js';

function seedPoints(ctx, amount) {
  return ctx.services.xp.applyChange({
    guildId: ctx.config.guild.id,
    userId: 'u1',
    amount,
    category: 'manual_bonus',
    refKey: `seed-${amount}`,
  });
}

function reversalInteraction(amount, reason = 'yanlış ekleme') {
  return makeInteraction({
    options: {
      users: { kullanici: { id: 'u1' } },
      integers: { miktar: amount },
      strings: { sebep: reason },
    },
  });
}

test('command /puan-geri-al: yetkisiz kullanıcı PermissionError alır', async () => {
  const ctx = makeCtx();
  const interaction = reversalInteraction(10);
  await assert.rejects(
    () => reversalCmd.execute(interaction, ctx),
    (err) => err instanceof PermissionError,
  );
});

test('command /puan-geri-al: boş sebep ValidationError verir', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const interaction = reversalInteraction(10, '   ');
  await assert.rejects(
    () => reversalCmd.execute(interaction, ctx),
    (err) => err instanceof ValidationError,
  );
});

test('command /puan-geri-al: puanı geri alır, ledger ve audit kaydı yazar', async () => {
  const ctx = makeCtx({ channels: { pointLog: 'point-log' } });
  ctx.services.discord.state.admin.add('admin1');
  const gid = ctx.config.guild.id;
  seedPoints(ctx, 100);

  const interaction = reversalInteraction(40);
  await reversalCmd.execute(interaction, ctx);

  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 60);
  assert.equal(interaction.calls.defers.length, 1);
  assert.equal(interaction.calls.defers[0].ephemeral, true);
  assert.equal(interaction.calls.edits.length, 1);
  const text = embedText(interaction.calls.edits[0]);
  assert.match(text, /-40/);
  assert.ok(embedOf(interaction.calls.edits[0]).footer.text.endsWith('Supervisor'));

  const ledger = ctx.services.db
    .prepare("SELECT * FROM xp_ledger WHERE category = 'manual_reversal'")
    .get();
  assert.ok(ledger);
  assert.equal(ledger.amount, -40);
  assert.equal(ledger.actor_id, 'admin1');
  assert.equal(ledger.reason, 'yanlış ekleme');
  assert.ok(ledger.ref_key.startsWith('manual:reversal:u1:'));

  const audit = ctx.services.db
    .prepare("SELECT * FROM audit_log WHERE type = 'manual_reversal'")
    .get();
  assert.ok(audit);
  assert.equal(audit.actor_id, 'admin1');
  assert.equal(audit.target_id, 'u1');
  assert.deepEqual(JSON.parse(audit.details), { amount: 40, reason: 'yanlış ekleme' });

  assert.equal(ctx.services.discord.state.messages.length, 1);
  assert.equal(ctx.services.discord.state.messages[0].channelId, 'point-log');
});

test('command /puan-geri-al: puan 0’da sınırlanır ve gerçekleşen tutar raporlanır', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const gid = ctx.config.guild.id;
  seedPoints(ctx, 10);

  const interaction = reversalInteraction(50);
  await reversalCmd.execute(interaction, ctx);

  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 0);
  const text = embedText(interaction.calls.edits[0]);
  assert.match(text, /-10/);
  assert.match(text, /0'da sınırlandı/);

  const ledger = ctx.services.db
    .prepare("SELECT * FROM xp_ledger WHERE category = 'manual_reversal'")
    .get();
  assert.equal(ledger.amount, -10);
});

test('command /puan-geri-al: aynı etkileşim ikinci kez puan düşmez', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const gid = ctx.config.guild.id;
  seedPoints(ctx, 100);

  const interaction = reversalInteraction(40);
  await reversalCmd.execute(interaction, ctx);
  await reversalCmd.execute(interaction, ctx);

  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 60);
  assert.equal(interaction.calls.edits.length, 2);
  assert.match(embedText(interaction.calls.edits[1]), /zaten uygulanmış/);
  const audits = ctx.services.db
    .prepare("SELECT COUNT(*) AS count FROM audit_log WHERE type = 'manual_reversal'")
    .get().count;
  assert.equal(audits, 1);
});
