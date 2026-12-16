import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';
import { CATEGORIES } from '../src/core/constants.js';

test('reset: resetUser kullanıcı verilerini siler ve puanı sıfırlar', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('u1');

  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 100,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'p',
  });
  ctx.services.registration.recordExternal({ staffId: 'u1', memberId: 'u2', externalId: 'e1' });

  await ctx.services.reset.resetUser(gid, 'u1', 'admin');

  const member = ctx.services.xp.getMember(gid, 'u1');
  assert.equal(member.points, 0);

  const ledger = ctx.services.db
    .prepare('SELECT COUNT(*) AS c FROM xp_ledger WHERE guild_id = ? AND user_id = ?')
    .get(gid, 'u1');
  assert.equal(ledger.c, 0);

  const regs = ctx.services.db
    .prepare('SELECT COUNT(*) AS c FROM registrations WHERE guild_id = ? AND staff_id = ?')
    .get(gid, 'u1');
  assert.equal(regs.c, 0);
});

test('reset: resetGuild tüm verileri temizler', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'a',
    amount: 50,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'a',
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'b',
    amount: 70,
    category: CATEGORIES.MANUAL_BONUS,
    refKey: 'b',
  });

  const result = await ctx.services.reset.resetGuild(gid, 'admin');

  const count = ctx.services.db
    .prepare('SELECT COUNT(*) AS c FROM xp_ledger WHERE guild_id = ?')
    .get(gid);
  assert.equal(count.c, 0);
  assert.equal(result.staffCount, 0);
});
