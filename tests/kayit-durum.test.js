import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError } from '../src/core/errors.js';
import * as regStatusCmd from '../src/commands/kayit-durum.js';

test('command /kayit-durum: yetkisiz kullanıcı reddedilir', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction();
  await assert.rejects(
    () => regStatusCmd.execute(interaction, ctx),
    (err) => err instanceof PermissionError,
  );
});

test('command /kayit-durum: kuyruk, ret nedenleri ve son kayıtları gösterir', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const gid = ctx.config.guild.id;
  const now = Date.now();
  const db = ctx.services.db;

  db.prepare(
    `INSERT INTO external_registrations (guild_id, staff_id, member_id, external_id, processed, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`,
  ).run(gid, '111111111111111111', '222222222222222222', 'ext-1', now);
  db.prepare(
    `INSERT INTO external_registrations (guild_id, staff_id, member_id, external_id, processed, created_at)
     VALUES (?, ?, ?, ?, 1, ?)`,
  ).run(gid, '111111111111111111', '222222222222222222', 'ext-2', now);

  ctx.services.audit.log({
    guildId: gid,
    type: 'external_registration_rejected',
    actorId: null,
    targetId: '999',
    details: { reason: 'not_staff', externalId: 'e1' },
    now,
  });
  ctx.services.audit.log({
    guildId: gid,
    type: 'external_registration_rejected',
    actorId: null,
    targetId: '999',
    details: { reason: 'not_staff', externalId: 'e2' },
    now,
  });
  ctx.services.audit.log({
    guildId: gid,
    type: 'external_registration_rejected',
    actorId: null,
    targetId: '999',
    details: { reason: 'duplicate', externalId: 'e3' },
    now,
  });

  db.prepare(
    `INSERT INTO registrations (guild_id, staff_id, member_id, source, external_id, points, created_at)
     VALUES (?, ?, ?, 'external', 'ext-1', 15, ?)`,
  ).run(gid, '111111111111111111', '222222222222222222', now);

  const interaction = makeInteraction({ userId: 'admin1' });
  await regStatusCmd.execute(interaction, ctx);

  const embed = embedOf(interaction.calls.edits[0]);
  assert.ok(embed.footer.text.endsWith('Supervisor'));
  const text = embedText(interaction.calls.edits[0]);
  assert.match(text, /İşlenmemiş: 1/);
  assert.match(text, /not_staff: 2/);
  assert.match(text, /duplicate: 1/);
  assert.match(text, /external/);
  assert.match(text, /<@111111111111111111>/);
});

test('command /kayit-durum: boş tablolarda güvenli', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const interaction = makeInteraction({ userId: 'admin1' });
  await regStatusCmd.execute(interaction, ctx);
  const text = embedText(interaction.calls.edits[0]);
  assert.match(text, /İşlenmemiş: 0/);
  assert.match(text, /Red kaydı yok/);
  assert.match(text, /Kayıt yok/);
});
