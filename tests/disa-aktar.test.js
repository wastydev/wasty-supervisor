import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, makeInteraction, embedOf } from './helpers.js';
import { PermissionError } from '../src/core/errors.js';
import * as exportCmd from '../src/commands/disa-aktar.js';

test('command /disa-aktar: yetkisiz kullanıcı reddedilir', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction();
  await assert.rejects(
    () => exportCmd.execute(interaction, ctx),
    (err) => err instanceof PermissionError,
  );
});

test('command /disa-aktar: yetkili istatistiklerini CSV olarak döner', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  ctx.services.discord.state.staff.add('staff1');
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'staff1',
    amount: 40,
    category: 'message',
    refKey: 'e1',
  });
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'staff1',
    amount: 25,
    category: 'invite',
    refKey: 'e2',
  });

  const csv = exportCmd.buildStaffCsv(ctx, ['staff1'], { start: 0, end: Number.MAX_SAFE_INTEGER });
  const lines = csv.trim().split('\n');
  assert.match(lines[0], /^user_id,points,voice_minutes,messages,valid_invites,registrations$/);
  assert.match(lines[1], /^staff1,65,0,1,0,0$/);

  const interaction = makeInteraction({ userId: 'admin1' });
  await exportCmd.execute(interaction, ctx);

  assert.equal(interaction.calls.defers.length, 1);
  assert.equal(interaction.calls.edits.length, 1);
  const edit = interaction.calls.edits[0];
  assert.equal(edit.files.length, 1);
  assert.equal(edit.files[0].name, 'yetkililer-tum-zamanlar.csv');
  const embed = embedOf(edit);
  assert.ok(embed.footer.text.endsWith('Supervisor'));
});
