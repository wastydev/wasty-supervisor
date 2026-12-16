import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';

const STAFF = '111111111111111111';
const MEMBER = '222222222222222222';

test('registration: parseLogMessage yetkili/üye ID çıkarır', () => {
  const ctx = makeCtx();
  const message = {
    content: `<@${STAFF}> tarafından Kayıt edilen: <@${MEMBER}> kayıt edildi.`,
    embeds: [],
  };
  const parsed = ctx.services.registration.parseLogMessage(message);
  assert.deepEqual(parsed, { staffId: STAFF, memberId: MEMBER });
});

test('registration: recordRegistration kayıt + puan verir', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add(STAFF);

  const r = ctx.services.registration.recordRegistration({
    staffId: STAFF,
    memberId: MEMBER,
    source: 'log',
    externalId: 'm1',
  });
  assert.equal(r.recorded, true);
  assert.equal(r.points, 15);
  assert.equal(ctx.services.xp.getMember(gid, STAFF).points, 15);
});

test('registration: aynı external_id tekilleştirilir', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add(STAFF);

  ctx.services.registration.recordRegistration({
    staffId: STAFF,
    memberId: MEMBER,
    source: 'log',
    externalId: 'm1',
  });
  const r2 = ctx.services.registration.recordRegistration({
    staffId: STAFF,
    memberId: MEMBER,
    source: 'log',
    externalId: 'm1',
  });
  assert.equal(r2.recorded, false);
  assert.equal(r2.reason, 'duplicate');
  assert.equal(ctx.services.xp.getMember(gid, STAFF).points, 15);
});

test('registration: yetkili olmayan kayıt sayılmaz', () => {
  const ctx = makeCtx();
  const r = ctx.services.registration.recordRegistration({
    staffId: '999',
    memberId: MEMBER,
    source: 'log',
    externalId: 'm1',
  });
  assert.equal(r.recorded, false);
  assert.equal(r.reason, 'not_staff');
});

test('registration: recordExternal harici köprü çalışır', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add(STAFF);

  const r = ctx.services.registration.recordExternal({ staffId: STAFF, memberId: MEMBER });
  assert.equal(r.recorded, true);
  const row = ctx.services.db
    .prepare('SELECT * FROM registrations WHERE guild_id = ? AND source = ?')
    .get(gid, 'external');
  assert.ok(row);
});

test('registration: handleLogMessage kanal uyumunda kayıt yakalar', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add(STAFF);
  const channelId = ctx.config.xp.register.logParser.channelId;

  const message = {
    id: 'logmsg1',
    guild: { id: gid },
    channel: { id: channelId },
    author: { id: 'bot1' },
    content: `<@${STAFF}> tarafından Kayıt edilen: <@${MEMBER}> kayıt edildi.`,
    embeds: [],
  };

  ctx.services.registration.handleLogMessage(message);
  assert.equal(ctx.services.xp.getMember(gid, STAFF).points, 15);
});
