import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError } from '../src/core/errors.js';
import * as denetimCmd from '../src/commands/denetim.js';

function seed(ctx) {
  const gid = ctx.config.guild.id;
  ctx.services.audit.log({
    guildId: gid,
    type: 'manual_bonus',
    actorId: 'admin1',
    targetId: 'u1',
    details: { amount: 10, reason: 'ilk' },
    now: 1000,
  });
  ctx.services.audit.log({
    guildId: gid,
    type: 'manual_penalty',
    actorId: 'admin2',
    targetId: 'u2',
    details: { amount: 5, reason: 'ikinci' },
    now: 2000,
  });
  ctx.services.audit.log({
    guildId: gid,
    type: 'manual_bonus',
    actorId: 'admin1',
    targetId: 'u3',
    details: { amount: 7, reason: 'üçüncü' },
    now: 3000,
  });
}

test('command /denetim: yetkisiz kullanıcı PermissionError alır', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction();
  await assert.rejects(
    () => denetimCmd.execute(interaction, ctx),
    (err) => err instanceof PermissionError,
  );
});

test('command /denetim: admin kayıtları en yeni önce görür', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  seed(ctx);

  const interaction = makeInteraction();
  await denetimCmd.execute(interaction, ctx);

  assert.equal(interaction.calls.defers.length, 1);
  assert.equal(interaction.calls.defers[0].ephemeral, true);
  assert.equal(interaction.calls.edits.length, 1);
  const embed = embedOf(interaction.calls.edits[0]);
  assert.ok(embed.footer.text.endsWith('Supervisor'));
  assert.match(embed.footer.text, /Toplam 3 kayıt/);

  const text = embedText(interaction.calls.edits[0]);
  assert.ok(text.indexOf('üçüncü') < text.indexOf('ikinci'));
  assert.ok(text.indexOf('ikinci') < text.indexOf('ilk'));
  assert.match(text, /<@admin1>/);
  assert.match(text, /<@u3>/);
});

test('command /denetim: tür ve kullanıcı filtreleri uygulanır', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  seed(ctx);

  const byType = makeInteraction({ options: { strings: { tur: 'manual_bonus' } } });
  await denetimCmd.execute(byType, ctx);
  let text = embedText(byType.calls.edits[0]);
  assert.match(embedOf(byType.calls.edits[0]).footer.text, /Toplam 2 kayıt/);
  assert.match(text, /ilk/);
  assert.match(text, /üçüncü/);
  assert.doesNotMatch(text, /ikinci/);

  const byTarget = makeInteraction({ options: { users: { kullanici: { id: 'u2' } } } });
  await denetimCmd.execute(byTarget, ctx);
  text = embedText(byTarget.calls.edits[0]);
  assert.match(embedOf(byTarget.calls.edits[0]).footer.text, /Toplam 1 kayıt/);
  assert.match(text, /ikinci/);
  assert.doesNotMatch(text, /ilk/);

  const byActor = makeInteraction({ options: { users: { kullanici: { id: 'admin1' } } } });
  await denetimCmd.execute(byActor, ctx);
  assert.match(embedOf(byActor.calls.edits[0]).footer.text, /Toplam 2 kayıt/);
});

test('command /denetim: boş tablo ve aralık dışı sayfa güvenli', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');

  const empty = makeInteraction();
  await denetimCmd.execute(empty, ctx);
  const emptyEmbed = embedOf(empty.calls.edits[0]);
  assert.match(emptyEmbed.description, /Kayıt bulunamadı/);
  assert.match(emptyEmbed.footer.text, /Toplam 0 kayıt/);

  const gid = ctx.config.guild.id;
  for (let i = 1; i <= 6; i += 1) {
    ctx.services.audit.log({
      guildId: gid,
      type: 'manual_bonus',
      actorId: 'admin1',
      targetId: `u${i}`,
      details: { reason: `kayit-${i}` },
      now: i * 1000,
    });
  }

  const outOfRange = makeInteraction({ options: { integers: { sayfa: 99 } } });
  await denetimCmd.execute(outOfRange, ctx);
  const embed = embedOf(outOfRange.calls.edits[0]);
  assert.match(embed.footer.text, /Sayfa 2\/2/);
  assert.match(embedText(outOfRange.calls.edits[0]), /kayit-1/);
  assert.doesNotMatch(embedText(outOfRange.calls.edits[0]), /kayit-6/);
});

test('command /denetim: csv seçeneği filtrelenmiş kayıtları dosya olarak döner', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  seed(ctx);

  const interaction = makeInteraction({
    userId: 'admin1',
    options: { strings: { tur: 'manual_bonus' }, booleans: { csv: true } },
  });
  await denetimCmd.execute(interaction, ctx);

  const edit = interaction.calls.edits[0];
  assert.equal(edit.files.length, 1);
  assert.equal(edit.files[0].name, 'denetim.csv');
  assert.ok(edit.files[0].attachment.toString('utf8').includes('manual_bonus'));
  assert.doesNotMatch(edit.files[0].attachment.toString('utf8'), /manual_penalty/);
  assert.match(embedOf(edit).footer.text, /CSV/);
});

test('command /denetim: uzun detaylar güvenli biçimde kısaltılır', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  ctx.services.audit.log({
    guildId: ctx.config.guild.id,
    type: 'manual_bonus',
    actorId: 'admin1',
    targetId: 'u1',
    details: { reason: 'x'.repeat(400) },
  });

  const interaction = makeInteraction();
  await denetimCmd.execute(interaction, ctx);
  const embed = embedOf(interaction.calls.edits[0]);

  assert.ok(embed.description.length < 400);
  assert.ok(embed.description.includes('…'));
});
