import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, embedText } from './helpers.js';
import { dateKey, addDays } from '../src/core/time.js';

import * as statCmd from '../src/commands/stat.js';
import * as topCmd from '../src/commands/top.js';
import * as addCmd from '../src/commands/puan-ekle.js';
import * as removeCmd from '../src/commands/puan-sil.js';
import * as resetCmd from '../src/commands/stat-sifirla.js';
import * as questCmd from '../src/commands/gorev.js';
import * as leaveCmd from '../src/commands/izin.js';
import * as achievementCmd from '../src/commands/basarim.js';
import * as panelCmd from '../src/commands/yetkili-panel.js';
import * as rankSyncCmd from '../src/commands/rutbe-senkron.js';
import { ValidationError } from '../src/core/errors.js';

let seq = 0;

function makeInteraction({ userId = 'admin1', options = {}, user = null } = {}) {
  seq += 1;
  const replies = [];
  const updates = [];
  const defers = [];
  const edits = [];
  const interaction = {
    id: `interaction-${seq}`,
    user: user || {
      id: userId,
      username: 'Admin',
      displayName: 'Admin',
      displayAvatarURL: () => null,
    },
    guild: { members: { cache: new Map() } },
    client: { users: { cache: new Map() } },
    options: {
      getUser: (name) => options.users?.[name] ?? null,
      getInteger: (name) => options.integers?.[name] ?? null,
      getString: (name) => options.strings?.[name] ?? null,
      getSubcommand: () => options.subcommand ?? null,
    },
    replied: false,
    deferred: false,
    async reply(payload) {
      this.replied = true;
      replies.push(payload);
      return payload;
    },
    async update(payload) {
      updates.push(payload);
      return payload;
    },
    async deferReply(payload) {
      this.deferred = true;
      defers.push(payload);
      return payload;
    },
    async editReply(payload) {
      edits.push(payload);
      return payload;
    },
    replies,
    updates,
    defers,
    edits,
  };
  return interaction;
}

test('command /stat: kendi istatistiğini yanıtlar', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction();
  await statCmd.execute(interaction, ctx);
  assert.equal(interaction.replies.length, 1);
  assert.equal(interaction.replies[0].embeds.length, 1);
  assert.equal(interaction.replies[0].components.length, 1);
});

test('command /top: sıralama görünümü döner', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.staff.add('u1');
  ctx.services.xp.applyChange({
    guildId: ctx.config.guild.id,
    userId: 'u1',
    amount: 50,
    category: 'manual_bonus',
    refKey: 'top-cmd',
  });
  const interaction = makeInteraction({
    options: { strings: { kategori: 'genel', donem: 'all' } },
  });
  await topCmd.execute(interaction, ctx);
  assert.equal(interaction.replies.length, 1);
  assert.equal(interaction.replies[0].embeds.length, 1);
});

test('command /puan-ekle: admin puan ekler ve loglar', async () => {
  const ctx = makeCtx({ channels: { pointLog: 'point-log' } });
  ctx.services.discord.state.admin.add('admin1');
  const interaction = makeInteraction({
    options: {
      users: { kullanici: { id: 'u1' } },
      integers: { miktar: 40 },
      strings: { sebep: 'test' },
    },
  });
  await addCmd.execute(interaction, ctx);
  assert.equal(ctx.services.xp.getMember(ctx.config.guild.id, 'u1').points, 40);
  assert.equal(interaction.defers.length, 1);
  assert.equal(interaction.edits.length, 1);
  assert.match(embedText(interaction.edits[0]), /\+40/);
  assert.ok(ctx.services.db.prepare('SELECT 1 FROM audit_log WHERE type = ?').get('manual_bonus'));
});

test('command /puan-sil: admin puan düşer', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 100,
    category: 'manual_bonus',
    refKey: 'penalty-seed',
  });
  const interaction = makeInteraction({
    options: {
      users: { kullanici: { id: 'u1' } },
      integers: { miktar: 30 },
      strings: { sebep: 'ceza' },
    },
  });
  await removeCmd.execute(interaction, ctx);
  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 70);
  assert.equal(interaction.defers.length, 1);
  assert.equal(interaction.edits.length, 1);
  assert.match(embedText(interaction.edits[0]), /-30/);
});

test('command /stat-sifirla: admin için onay butonları üretir', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const interaction = makeInteraction({
    options: {
      subcommand: 'kullanici',
      users: { kullanici: { id: 'u1' } },
    },
  });
  await resetCmd.execute(interaction, ctx);
  assert.equal(interaction.replies.length, 1);
  assert.equal(interaction.replies[0].embeds.length, 1);
  assert.ok(interaction.replies[0].components.length > 0);
});

test('command /gorev: görev ve seri görünümü döner', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction();
  await questCmd.execute(interaction, ctx);
  assert.equal(interaction.replies.length, 1);
  assert.equal(interaction.replies[0].embeds.length, 1);
});

test('command /izin: talep, durum, bekleyen ve iptal akışları', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  const tz = ctx.config.timezone;
  ctx.services.discord.state.staff.add('staff1');
  ctx.services.discord.state.manager.add('manager1');
  const startKey = addDays(dateKey(Date.now() + 3 * 86400000, tz), 0);
  const endKey = addDays(startKey, 2);

  const reqInteraction = makeInteraction({
    userId: 'staff1',
    options: {
      subcommand: 'talep',
      strings: { baslangic: startKey, bitis: endKey, sebep: 'test izni' },
    },
  });
  await leaveCmd.execute(reqInteraction, ctx);
  assert.equal(reqInteraction.defers.length, 1);
  assert.equal(reqInteraction.edits.length, 1);
  assert.match(embedText(reqInteraction.edits[0]), /oluşturuldu/);

  const row = ctx.services.db
    .prepare('SELECT * FROM leave_requests WHERE guild_id = ? AND user_id = ?')
    .get(gid, 'staff1');
  assert.ok(row);

  const statusInteraction = makeInteraction({
    userId: 'staff1',
    options: { subcommand: 'durum' },
  });
  await leaveCmd.execute(statusInteraction, ctx);
  assert.match(embedText(statusInteraction.replies[0]), /Beklemede/);

  const pendingInteraction = makeInteraction({
    userId: 'manager1',
    options: { subcommand: 'bekleyen' },
  });
  await leaveCmd.execute(pendingInteraction, ctx);
  assert.match(embedText(pendingInteraction.replies[0]), new RegExp(`#${row.id}`));

  const cancelInteraction = makeInteraction({
    userId: 'staff1',
    options: { subcommand: 'iptal' },
  });
  await leaveCmd.execute(cancelInteraction, ctx);
  assert.match(embedText(cancelInteraction.replies[0]), /iptal edildi/);
  assert.equal(ctx.services.leave.get(gid, row.id).status, 'cancelled');
});

test('command /basarim: başarım listesini yanıtlar', async () => {
  const ctx = makeCtx({
    achievements: [
      {
        key: 'a1',
        label: 'İlk',
        description: 'Açıklama',
        metric: 'messages',
        threshold: 1,
        roleId: '',
        bonusPoints: 0,
      },
    ],
  });
  const interaction = makeInteraction();
  await achievementCmd.execute(interaction, ctx);
  assert.equal(interaction.replies.length, 1);
  assert.equal(interaction.replies[0].embeds.length, 1);
});

test('command /yetkili-panel: paneli oluşturur ve yanıtlar', async () => {
  const ctx = makeCtx({ channels: { panel: 'panel-chan' } });
  ctx.services.discord.state.manager.add('manager1');
  const interaction = makeInteraction({ userId: 'manager1' });
  await panelCmd.execute(interaction, ctx);
  assert.equal(interaction.defers.length, 1);
  assert.equal(interaction.edits.length, 1);
  assert.match(embedText(interaction.edits[0]), /Panel güncellendi/);
  assert.ok(ctx.services.panel._get('panel.message'));
});

test('command /yetkili-panel: createOrUpdate null dönerse hata uyarısı verir', async () => {
  const ctx = makeCtx({ channels: { panel: 'panel-chan' } });
  ctx.services.discord.state.manager.add('manager1');
  delete ctx.services.discord.sendMessage;
  const interaction = makeInteraction({ userId: 'manager1' });
  await assert.rejects(
    () => panelCmd.execute(interaction, ctx),
    (err) => err instanceof ValidationError && /erişimi/.test(err.message),
  );
  assert.equal(interaction.replies.length, 0);
});

test('command /rutbe-senkron: rollerini eşitler', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.admin.add('admin1');
  ctx.services.discord.state.staff.add('staff1');
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'staff1',
    amount: 150,
    category: 'manual_bonus',
    refKey: 'rank-sync-cmd',
  });
  const interaction = makeInteraction({ userId: 'admin1' });
  await rankSyncCmd.execute(interaction, ctx);
  assert.equal(interaction.defers.length, 1);
  assert.match(embedText(interaction.edits[0]), /1 rütbe güncellendi/);
  assert.equal(ctx.services.xp.getMember(gid, 'staff1').rank_index, 1);
});
