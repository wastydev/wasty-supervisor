import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError } from '../src/core/errors.js';
import * as historyCmd from '../src/commands/puan-gecmis.js';

function seed(ctx) {
  const guildId = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId,
    userId: 'u1',
    amount: 50,
    category: 'manual_bonus',
    reason: 'ilk',
    refKey: 'h1',
    now: 1000,
  });
  ctx.services.xp.applyChange({
    guildId,
    userId: 'u1',
    amount: 1,
    category: 'message',
    reason: 'mesaj',
    refKey: 'h2',
    now: 2000,
  });
}

test('command /puan-gecmis: kullanıcı kendi geçmişini görür', async () => {
  const ctx = makeCtx();
  seed(ctx);
  const interaction = makeInteraction({ userId: 'u1' });
  await historyCmd.execute(interaction, ctx);

  assert.equal(interaction.calls.replies.length, 1);
  assert.equal(interaction.calls.replies[0].ephemeral, true);
  const embed = embedOf(interaction.calls.replies[0]);
  assert.match(embed.description, /\+50/);
  assert.match(embed.description, /ilk/);
  assert.match(embed.description, /message/);
  assert.ok(embed.footer.text.endsWith('Supervisor'));
  assert.match(embed.footer.text, /Toplam 2 kayıt/);
});

test('command /puan-gecmis: başkasının geçmişi için admin gerekir', async () => {
  const ctx = makeCtx();
  seed(ctx);
  const denied = makeInteraction({
    userId: 'u2',
    options: { users: { kullanici: { id: 'u1' } } },
  });
  await assert.rejects(
    () => historyCmd.execute(denied, ctx),
    (err) => err instanceof PermissionError,
  );

  ctx.services.discord.state.admin.add('admin1');
  const allowed = makeInteraction({
    userId: 'admin1',
    options: { users: { kullanici: { id: 'u1' } } },
  });
  await historyCmd.execute(allowed, ctx);
  assert.equal(allowed.calls.replies.length, 1);
  assert.match(embedText(allowed.calls.replies[0]), /ilk/);
});

test('command /puan-gecmis: kategori filtresi ve sayfalama', async () => {
  const ctx = makeCtx();
  seed(ctx);
  const guildId = ctx.config.guild.id;
  for (let i = 1; i <= 9; i += 1) {
    ctx.services.xp.applyChange({
      guildId,
      userId: 'u1',
      amount: 1,
      category: 'voice',
      reason: `ses-${i}`,
      refKey: `v${i}`,
      now: 3000 + i,
    });
  }

  const filtered = makeInteraction({
    userId: 'u1',
    options: { strings: { kategori: 'manual_bonus' } },
  });
  await historyCmd.execute(filtered, ctx);
  const filteredEmbed = embedOf(filtered.calls.replies[0]);
  assert.match(filteredEmbed.footer.text, /Toplam 1 kayıt/);
  assert.match(filteredEmbed.description, /ilk/);
  assert.doesNotMatch(filteredEmbed.description, /ses-1/);

  const page2 = makeInteraction({
    userId: 'u1',
    options: { integers: { sayfa: 99 } },
  });
  await historyCmd.execute(page2, ctx);
  const pageEmbed = embedOf(page2.calls.replies[0]);
  assert.match(pageEmbed.footer.text, /Sayfa 2\/2/);
});

test('command /puan-gecmis: boş geçmiş güvenli mesaj döner', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction({ userId: 'u1' });
  await historyCmd.execute(interaction, ctx);
  const embed = embedOf(interaction.calls.replies[0]);
  assert.match(embed.description, /Kayıt bulunamadı/);
  assert.match(embed.footer.text, /Toplam 0 kayıt/);
});
