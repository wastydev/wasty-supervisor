import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import { PermissionError } from '../src/core/errors.js';
import * as saglikCmd from '../src/commands/saglik.js';

test('command /saglik: yetkisiz kullanıcı PermissionError alır', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction();
  await assert.rejects(
    () => saglikCmd.execute(interaction, ctx),
    (err) => err instanceof PermissionError,
  );
});

test('command /saglik: admin boş tablolarda güvenli rapor alır', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');

  const interaction = makeInteraction();
  await saglikCmd.execute(interaction, ctx);

  assert.equal(interaction.calls.defers.length, 1);
  assert.equal(interaction.calls.defers[0].ephemeral, true);
  assert.equal(interaction.calls.edits.length, 1);
  const embed = embedOf(interaction.calls.edits[0]);
  assert.match(embed.title, /Sağlık Raporu/);
  assert.ok(embed.footer.text.endsWith('Supervisor'));

  const names = embed.fields.map((f) => f.name);
  for (const label of ['Süreç', 'Veritabanı', 'Zamanlayıcı', 'Terfiler', 'Harici Kayıt Kuyruğu']) {
    assert.ok(
      names.some((n) => n.includes(label)),
      `missing field: ${label}`,
    );
  }

  const text = embedText(interaction.calls.edits[0]);
  const migrationCount = ctx.services.db
    .prepare('SELECT COUNT(*) AS count FROM schema_migrations')
    .get().count;
  assert.ok(text.includes(`Migration: ${migrationCount}`));
  assert.match(text, /kayıt yok/);
  assert.match(text, /Bekleyen: 0/);
  assert.match(text, /İşlenmemiş: 0 • Reddedilen: 0/);
});

test('command /saglik: bekleyen terfi, scheduler ve harici kuyruk sayıları', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const gid = ctx.config.guild.id;
  const db = ctx.services.db;
  const now = Date.now();

  db.prepare('INSERT INTO scheduler_runs (run_key, ran_at) VALUES (?, ?)').run(
    'daily:2026-12-17',
    now - 60000,
  );
  db.prepare(
    `INSERT INTO promotions (guild_id, user_id, rank_key, from_key, status, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?)`,
  ).run(gid, 'u1', 'mid', 'base', now);
  db.prepare(
    `INSERT INTO external_registrations (guild_id, staff_id, member_id, external_id, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(gid, '111111111111111111', '222222222222222222', 'ext-queued', now);
  ctx.services.audit.log({
    guildId: gid,
    type: 'external_registration_rejected',
    actorId: null,
    targetId: '999',
    details: { reason: 'not_staff' },
    now,
  });

  const interaction = makeInteraction();
  await saglikCmd.execute(interaction, ctx);
  const text = embedText(interaction.calls.edits[0]);

  assert.match(text, /daily:2026-12-17/);
  assert.match(text, /Bekleyen: 1/);
  assert.match(text, /İşlenmemiş: 1 • Reddedilen: 1/);
});
