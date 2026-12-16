import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError, ValidationError } from '../src/core/errors.js';
import * as disputeCmd from '../src/commands/puan-itiraz.js';
import * as corrHandler from '../src/interactions/handlers/corr.js';

function seed(ctx) {
  const gid = ctx.config.guild.id;
  const res = ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 100,
    category: 'manual_bonus',
    reason: 'yanlış bonus',
    refKey: 'dispute-seed',
    actorId: 'admin1',
  });
  const ledger = ctx.services.db
    .prepare('SELECT * FROM xp_ledger WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1')
    .get(gid, 'u1');
  return { gid, ledger, res };
}

test('command /puan-itiraz: kullanıcı kendi hareketi için talep açar', async () => {
  const ctx = makeCtx({ channels: { pointLog: 'point-log' } });
  const { gid, ledger } = seed(ctx);

  const interaction = makeInteraction({
    userId: 'u1',
    options: { integers: { islem: ledger.id }, strings: { sebep: 'yanlış işlem' } },
  });
  await disputeCmd.execute(interaction, ctx);

  assert.equal(interaction.calls.defers.length, 1);
  assert.equal(interaction.calls.edits.length, 1);
  const request = ctx.services.db
    .prepare('SELECT * FROM correction_requests WHERE guild_id = ?')
    .get(gid);
  assert.equal(request.status, 'pending');
  assert.equal(request.ledger_id, ledger.id);
  assert.equal(request.amount, 100);
  assert.match(embedText(interaction.calls.edits[0]), /oluşturuldu/i);

  assert.ok(
    ctx.services.db.prepare("SELECT 1 FROM audit_log WHERE type = 'correction_requested'").get(),
  );
  assert.equal(ctx.services.discord.state.messages.length, 1);
  const msg = ctx.services.discord.state.messages[0];
  assert.equal(msg.channelId, 'point-log');
  const [approve, reject] = msg.payload.components[0].components;
  assert.equal(approve.data.custom_id, `corr:approve:${request.id}`);
  assert.equal(reject.data.custom_id, `corr:reject:${request.id}`);

  const duplicate = makeInteraction({
    userId: 'u1',
    options: { integers: { islem: ledger.id }, strings: { sebep: 'tekrar' } },
  });
  await assert.rejects(
    () => disputeCmd.execute(duplicate, ctx),
    (err) => err instanceof ValidationError,
  );
});

test('command /puan-itiraz: başkasının hareketi ve yanlış ledger reddedilir', async () => {
  const ctx = makeCtx();
  const { ledger } = seed(ctx);

  const other = makeInteraction({
    userId: 'u2',
    options: { integers: { islem: ledger.id }, strings: { sebep: 'x' } },
  });
  await assert.rejects(
    () => disputeCmd.execute(other, ctx),
    (err) => err instanceof ValidationError,
  );

  const missing = makeInteraction({
    userId: 'u1',
    options: { integers: { islem: 99999 }, strings: { sebep: 'x' } },
  });
  await assert.rejects(
    () => disputeCmd.execute(missing, ctx),
    (err) => err instanceof ValidationError,
  );
});

test('düzeltme handler: yönetici onayı puanı geri alır', async () => {
  const ctx = makeCtx({ channels: { pointLog: 'point-log' } });
  const { gid, ledger } = seed(ctx);
  await disputeCmd.execute(
    makeInteraction({
      userId: 'u1',
      options: { integers: { islem: ledger.id }, strings: { sebep: 'yanlış işlem' } },
    }),
    ctx,
  );
  const request = ctx.services.db
    .prepare('SELECT * FROM correction_requests WHERE guild_id = ?')
    .get(gid);

  const denied = makeInteraction({ userId: 'staff2' });
  await assert.rejects(
    () => corrHandler.execute(denied, ctx, ['corr', 'approve', String(request.id)]),
    (err) => err instanceof PermissionError,
  );

  ctx.services.discord.state.manager.add('manager1');
  const interaction = makeInteraction({ userId: 'manager1' });
  await corrHandler.execute(interaction, ctx, ['corr', 'approve', String(request.id)]);

  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 0);
  const reversal = ctx.services.db
    .prepare("SELECT * FROM xp_ledger WHERE category = 'manual_reversal'")
    .get();
  assert.ok(reversal);
  assert.equal(reversal.amount, -100);
  assert.equal(reversal.actor_id, 'manager1');

  const updated = ctx.services.db
    .prepare('SELECT * FROM correction_requests WHERE id = ?')
    .get(request.id);
  assert.equal(updated.status, 'approved');
  assert.equal(updated.reviewer_id, 'manager1');
  assert.ok(updated.decided_at);
  assert.ok(
    ctx.services.db.prepare("SELECT 1 FROM audit_log WHERE type = 'correction_approved'").get(),
  );
  assert.equal(interaction.calls.updates.length, 1);
  assert.match(embedOf(interaction.calls.updates[0]).title, /Onaylandı/);
});

test('düzeltme handler: red puanı değiştirmez', async () => {
  const ctx = makeCtx();
  const { gid, ledger } = seed(ctx);
  await disputeCmd.execute(
    makeInteraction({
      userId: 'u1',
      options: { integers: { islem: ledger.id }, strings: { sebep: 'yanlış işlem' } },
    }),
    ctx,
  );
  const request = ctx.services.db
    .prepare('SELECT * FROM correction_requests WHERE guild_id = ?')
    .get(gid);

  ctx.services.discord.state.manager.add('manager1');
  const interaction = makeInteraction({ userId: 'manager1' });
  await corrHandler.execute(interaction, ctx, ['corr', 'reject', String(request.id)]);

  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 100);
  const updated = ctx.services.db
    .prepare('SELECT * FROM correction_requests WHERE id = ?')
    .get(request.id);
  assert.equal(updated.status, 'rejected');
  assert.ok(
    ctx.services.db.prepare("SELECT 1 FROM audit_log WHERE type = 'correction_rejected'").get(),
  );
  assert.match(embedOf(interaction.calls.updates[0]).title, /Reddedildi/);
});
