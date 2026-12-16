import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';
import { pollExternal } from '../src/integrations/registrationBridge.js';

const STAFF = '111111111111111111';
const MEMBER = '222222222222222222';

function insertRow(ctx, staffId, externalId) {
  ctx.services.db
    .prepare(
      `INSERT INTO external_registrations (guild_id, staff_id, member_id, external_id, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(ctx.config.guild.id, staffId, MEMBER, externalId, Date.now());
}

test('registrationBridge: geçersiz satır sessizce yutulmaz, audit_log’a red kaydı düşer', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  insertRow(ctx, '999', 'ext-invalid');

  const processed = await pollExternal(ctx);

  assert.equal(processed, 0);
  const row = ctx.services.db
    .prepare('SELECT processed FROM external_registrations WHERE external_id = ?')
    .get('ext-invalid');
  assert.equal(row.processed, 1);

  const audit = ctx.services.db
    .prepare('SELECT * FROM audit_log WHERE guild_id = ? AND type = ?')
    .get(gid, 'external_registration_rejected');
  assert.ok(audit, 'reddedilen harici kayıt audit_log’a yazılmalı');
  assert.equal(audit.target_id, '999');
  assert.equal(JSON.parse(audit.details).reason, 'not_staff');
  assert.equal(JSON.parse(audit.details).externalId, 'ext-invalid');
});

test('registrationBridge: geçerli satır puanlanır ve red kaydı düşmez', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add(STAFF);
  insertRow(ctx, STAFF, 'ext-valid');

  const processed = await pollExternal(ctx);

  assert.equal(processed, 1);
  const rejected = ctx.services.db
    .prepare(
      "SELECT COUNT(*) AS count FROM audit_log WHERE type = 'external_registration_rejected'",
    )
    .get();
  assert.equal(rejected.count, 0);
  assert.ok(
    ctx.services.db
      .prepare("SELECT * FROM registrations WHERE guild_id = ? AND source = 'external'")
      .get(gid),
  );
});

test('registrationBridge: beklenmeyen hata satırı işlenmiş saymaz, sonraki tura bırakır', async () => {
  const ctx = makeCtx();
  insertRow(ctx, STAFF, 'ext-boom');
  ctx.services.registration.recordExternal = () => {
    throw new Error('boom');
  };

  const processed = await pollExternal(ctx);

  assert.equal(processed, 0);
  const row = ctx.services.db
    .prepare('SELECT processed FROM external_registrations WHERE external_id = ?')
    .get('ext-boom');
  assert.equal(row.processed, 0);
});
