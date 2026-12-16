import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError } from '../src/core/errors.js';
import * as promoHandler from '../src/interactions/handlers/promo.js';

async function seedApproval() {
  const ctx = makeCtx({
    roles: { requirePromotionApproval: true },
    channels: { promotionLog: 'promo-chan' },
  });
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('s1');
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 's1',
    amount: 150,
    category: 'manual_bonus',
    refKey: 'promo-seed',
  });
  await ctx.services.rank.sync(gid, 's1', { now: Date.now() });
  const row = ctx.services.db
    .prepare("SELECT * FROM promotions WHERE guild_id = ? AND user_id = 's1'")
    .get(gid);
  return { ctx, gid, row };
}

test('onay kuyruğu: terfi otomatik uygulanmaz, onay isteği gönderilir', async () => {
  const { ctx, gid, row } = await seedApproval();

  assert.equal(row.status, 'pending_approval');
  assert.equal(ctx.services.xp.getMember(gid, 's1').rank_index, -1);
  assert.equal(ctx.services.discord.state.roles.get('s1'), undefined);

  assert.equal(ctx.services.discord.state.messages.length, 1);
  const msg = ctx.services.discord.state.messages[0];
  assert.equal(msg.channelId, 'promo-chan');
  const embed = embedOf(msg.payload);
  assert.match(embed.title, /Onayı Bekliyor/);
  assert.match(embedText(msg.payload), /<@s1>/);
  assert.match(embed.footer.text, /Supervisor/);
  const [approve, reject] = msg.payload.components[0].components;
  assert.equal(approve.data.custom_id, `promo:approve:${row.id}`);
  assert.equal(reject.data.custom_id, `promo:reject:${row.id}`);

  // İkinci senkron aynı talebi tekrar duyurmaz.
  await ctx.services.rank.sync(gid, 's1', { now: Date.now() });
  assert.equal(ctx.services.discord.state.messages.length, 1);
});

test('onay kuyruğu: yönetici onayı rolü uygular ve audit yazar', async () => {
  const { ctx, gid, row } = await seedApproval();
  ctx.services.discord.state.manager.add('manager1');

  const interaction = makeInteraction({ userId: 'manager1' });
  await promoHandler.execute(interaction, ctx, ['promo', 'approve', String(row.id)]);

  assert.equal(ctx.services.xp.getMember(gid, 's1').rank_index, 1);
  assert.ok(ctx.services.discord.state.roles.get('s1').has('222222222222222222'));
  const updated = ctx.services.db.prepare('SELECT * FROM promotions WHERE id = ?').get(row.id);
  assert.equal(updated.status, 'applied');
  assert.ok(updated.applied_at);
  assert.ok(
    ctx.services.db.prepare("SELECT 1 FROM audit_log WHERE type = 'promotion_approved'").get(),
  );
  assert.equal(interaction.calls.updates.length, 1);
  assert.match(embedOf(interaction.calls.updates[0]).title, /Onaylandı/);
  assert.deepEqual(interaction.calls.updates[0].components, []);
});

test('onay kuyruğu: yetkisiz reddedilir, yönetici reddi rol vermez', async () => {
  const { ctx, gid, row } = await seedApproval();

  const outsider = makeInteraction({ userId: 'staff2' });
  await assert.rejects(
    () => promoHandler.execute(outsider, ctx, ['promo', 'approve', String(row.id)]),
    (err) => err instanceof PermissionError,
  );

  ctx.services.discord.state.manager.add('manager1');
  const interaction = makeInteraction({ userId: 'manager1' });
  await promoHandler.execute(interaction, ctx, ['promo', 'reject', String(row.id)]);

  assert.equal(ctx.services.xp.getMember(gid, 's1').rank_index, -1);
  assert.equal(ctx.services.discord.state.roles.get('s1'), undefined);
  const updated = ctx.services.db.prepare('SELECT * FROM promotions WHERE id = ?').get(row.id);
  assert.equal(updated.status, 'rejected');
  assert.ok(
    ctx.services.db.prepare("SELECT 1 FROM audit_log WHERE type = 'promotion_rejected'").get(),
  );
  assert.match(embedOf(interaction.calls.updates[0]).title, /Reddedildi/);
});
