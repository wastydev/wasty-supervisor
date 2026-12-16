import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf, embedText } from './helpers.js';
import * as careerCmd from '../src/commands/kariyer.js';

test('command /kariyer: rütbe, kalan puan ve terfi geçmişi gösterilir', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 150,
    category: 'manual_bonus',
    refKey: 'k1',
  });
  await ctx.services.rank.sync(gid, 'u1', { now: Date.now() });

  const interaction = makeInteraction({
    userId: 'admin1',
    options: { users: { kullanici: { id: 'u1' } } },
  });
  await careerCmd.execute(interaction, ctx);

  assert.equal(interaction.calls.replies.length, 1);
  const embed = embedOf(interaction.calls.replies[0]);
  assert.ok(embed.footer.text.endsWith('Supervisor'));
  const text = embedText(interaction.calls.replies[0]);
  assert.match(text, /Yetkili/);
  assert.match(text, /150/);
  assert.match(text, /Kalan: \*\*150\*\*/);
  assert.match(text, /mid/);
  assert.match(text, /Uygulandı/);
});

test('command /kariyer: terfi bekletmesi ve kaydı olmayan kullanıcı', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.ensureMember(gid, 'u2');
  const holdUntil = Date.now() + 3 * 86400000;
  ctx.services.db
    .prepare('UPDATE members SET promotion_hold_until = ? WHERE guild_id = ? AND user_id = ?')
    .run(holdUntil, gid, 'u2');

  const held = makeInteraction({
    userId: 'u2',
    options: { users: { kullanici: { id: 'u2' } } },
  });
  await careerCmd.execute(held, ctx);
  assert.match(embedText(held.calls.replies[0]), /Bekletme/);

  const stranger = makeInteraction({
    userId: 'admin1',
    options: { users: { kullanici: { id: 'u3' } } },
  });
  await careerCmd.execute(stranger, ctx);
  const text = embedText(stranger.calls.replies[0]);
  assert.match(text, /Toplam Puan/);
  assert.match(text, /\*\*0\*\*/);
});
