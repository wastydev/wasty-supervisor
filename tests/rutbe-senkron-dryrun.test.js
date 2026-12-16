import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedText } from './helpers.js';
import * as rankSyncCmd from '../src/commands/rutbe-senkron.js';

test('command /rutbe-senkron: deneme modu rol ve DB değiştirmez', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.admin.add('admin1');
  ctx.services.discord.state.staff.add('staff1');
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'staff1',
    amount: 150,
    category: 'manual_bonus',
    refKey: 'dry-seed',
  });

  const interaction = makeInteraction({
    userId: 'admin1',
    options: { booleans: { deneme: true } },
  });
  await rankSyncCmd.execute(interaction, ctx);

  const text = embedText(interaction.calls.edits[0]);
  assert.match(text, /Deneme modu/);
  assert.match(text, /1 değişiklik/);
  assert.match(text, /mid/);

  assert.equal(ctx.services.xp.getMember(gid, 'staff1').rank_index, -1);
  assert.equal(ctx.services.discord.state.roles.get('staff1'), undefined);
  assert.equal(ctx.services.db.prepare('SELECT COUNT(*) AS c FROM promotions').get().c, 0);
});
