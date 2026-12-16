import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';

const DAY = 86400000;
// Zaman bağımlı sahte hesap kontrolü için referans anı güncel tutulur.
const NOW = Date.now();

function member(id, createdTimestamp, guildId = '123456789012345678') {
  return { id, guild: { id: guildId }, user: { createdTimestamp } };
}

test('invite: sahte hesap puan kazandırmaz', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('staff1');
  ctx.services.invite.cache = new Map([['ABC', { inviterId: 'staff1', uses: 0 }]]);
  ctx.services.discord.state.invites = [{ code: 'ABC', inviterId: 'staff1', uses: 1 }];

  await ctx.services.invite.handleMemberAdd(member('m1', NOW)); // yeni hesap -> fake

  const join = ctx.services.db
    .prepare('SELECT * FROM invite_joins WHERE guild_id = ? AND member_id = ?')
    .get(gid, 'm1');
  assert.equal(join.fake, 1);
  assert.equal(join.reward_awarded, 0);
  assert.equal(ctx.services.xp.getMember(gid, 'staff1').points, 0);
});

test('invite: geçerli davet davetçiye puan kazandırır', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('staff1');
  ctx.services.invite.cache = new Map([['ABC', { inviterId: 'staff1', uses: 0 }]]);
  ctx.services.discord.state.invites = [{ code: 'ABC', inviterId: 'staff1', uses: 1 }];

  await ctx.services.invite.handleMemberAdd(member('m1', NOW - 8 * DAY));

  const join = ctx.services.db
    .prepare('SELECT * FROM invite_joins WHERE guild_id = ? AND member_id = ?')
    .get(gid, 'm1');
  assert.equal(join.fake, 0);
  assert.equal(join.reward_awarded, 1);
  assert.equal(ctx.services.xp.getMember(gid, 'staff1').points, 25);
});

test('invite: davet edilen ayrılınca puan geri alınır (tek sefer)', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('staff1');
  ctx.services.invite.cache = new Map([['ABC', { inviterId: 'staff1', uses: 0 }]]);
  ctx.services.discord.state.invites = [{ code: 'ABC', inviterId: 'staff1', uses: 1 }];

  await ctx.services.invite.handleMemberAdd(member('m1', NOW - 8 * DAY));
  assert.equal(ctx.services.xp.getMember(gid, 'staff1').points, 25);

  await ctx.services.invite.handleMemberRemove(member('m1', NOW - 8 * DAY));
  assert.equal(ctx.services.xp.getMember(gid, 'staff1').points, 0);

  await ctx.services.invite.handleMemberRemove(member('m1', NOW - 8 * DAY));
  assert.equal(ctx.services.xp.getMember(gid, 'staff1').points, 0); // ikinci sefer iade yok
});

test('invite: uniqueRewardOnce aktifken yeniden katılım ödüllendirilmez', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('staff1');

  // İlk katılım: ödül verildi
  ctx.services.invite.cache = new Map([['ABC', { inviterId: 'staff1', uses: 0 }]]);
  ctx.services.discord.state.invites = [{ code: 'ABC', inviterId: 'staff1', uses: 1 }];
  await ctx.services.invite.handleMemberAdd(member('m1', NOW - 8 * DAY));
  assert.equal(ctx.services.xp.getMember(gid, 'staff1').points, 25);

  // İkinci katılım: yeni davet, ama aynı üye -> ödül yok
  ctx.services.invite.cache = new Map([['DEF', { inviterId: 'staff1', uses: 0 }]]);
  ctx.services.discord.state.invites = [{ code: 'DEF', inviterId: 'staff1', uses: 1 }];
  await ctx.services.invite.handleMemberAdd(member('m1', NOW - 8 * DAY));
  assert.equal(ctx.services.xp.getMember(gid, 'staff1').points, 25);
});
