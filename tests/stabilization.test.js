import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, embedOf, embedText } from './helpers.js';
import { PermissionError, ValidationError } from '../src/core/errors.js';
import { handleInteractionError } from '../src/core/errorHandler.js';
import { handleInteraction } from '../src/interactions/index.js';
import interactionCreate from '../src/events/interactionCreate.js';
import { deferEphemeral, respond } from '../src/core/respond.js';
import { addDays, dateKey } from '../src/core/time.js';
import * as leaveCmd from '../src/commands/izin.js';
import * as questCmd from '../src/commands/gorev.js';
import * as panelCmd from '../src/commands/yetkili-panel.js';
import * as rankSyncCmd from '../src/commands/rutbe-senkron.js';
import * as addCmd from '../src/commands/puan-ekle.js';
import * as removeCmd from '../src/commands/puan-sil.js';
import * as resetCmd from '../src/commands/stat-sifirla.js';
import { execute as leaveHandler } from '../src/interactions/handlers/leave.js';
import { execute as panelHandler } from '../src/interactions/handlers/panel.js';
import { execute as resetHandler } from '../src/interactions/handlers/reset.js';
import { execute as topHandler } from '../src/interactions/handlers/top.js';
import { execute as statHandler } from '../src/interactions/handlers/stat.js';

let seq = 0;

function makeInteraction({
  userId = 'user1',
  type = 'button',
  commandName = '',
  customId = '',
  options = {},
  message = undefined,
} = {}) {
  const calls = { replies: [], updates: [], defers: [], edits: [], follows: [] };
  const interaction = {
    id: `int-${++seq}`,
    commandName,
    customId,
    message,
    user: {
      id: userId,
      username: 'User',
      displayName: 'User',
      displayAvatarURL: () => null,
    },
    guild: { members: { cache: new Map() } },
    client: { users: { cache: new Map() } },
    replied: false,
    deferred: false,
    options: {
      getUser: (name) => options.users?.[name] ?? null,
      getInteger: (name) => options.integers?.[name] ?? null,
      getString: (name) => options.strings?.[name] ?? null,
      getSubcommand: () => options.subcommand ?? null,
    },
    async reply(payload) {
      this.replied = true;
      calls.replies.push(payload);
      return { id: `r${calls.replies.length}` };
    },
    async deferReply(payload) {
      this.deferred = true;
      calls.defers.push(payload);
    },
    async editReply(payload) {
      calls.edits.push(payload);
      return { id: `e${calls.edits.length}` };
    },
    async followUp(payload) {
      calls.follows.push(payload);
      return { id: `f${calls.follows.length}` };
    },
    async update(payload) {
      this.replied = true;
      calls.updates.push(payload);
      return { id: `u${calls.updates.length}` };
    },
    isChatInputCommand: () => type === 'command',
    isButton: () => type === 'button',
    isStringSelectMenu: () => false,
    isModalSubmit: () => false,
    calls,
  };
  return interaction;
}

test('respond: taze etkileşimde reply+ephemeral, deferred’da editReply, yanıtlanmışta followUp kullanır', async () => {
  const fresh = makeInteraction();
  await respond(fresh, { content: 'x' });
  assert.equal(fresh.calls.replies.length, 1);
  assert.equal(fresh.calls.replies[0].ephemeral, true);

  const deferred = makeInteraction();
  assert.equal(await deferEphemeral(deferred), true);
  assert.equal(await deferEphemeral(deferred), false);
  await respond(deferred, { embeds: [embedOf({ embeds: [] })] });
  assert.equal(deferred.calls.defers.length, 1);
  assert.equal(deferred.calls.edits.length, 1);
  assert.equal('ephemeral' in deferred.calls.edits[0], false);
  assert.equal(deferred.calls.replies.length, 0);

  const replied = makeInteraction();
  replied.replied = true;
  await respond(replied, { content: 'y' });
  assert.equal(replied.calls.follows.length, 1);
  assert.equal(replied.calls.follows[0].ephemeral, true);
});

test('errorHandler: deferred etkileşimde editReply ile uyarı embed’i döner', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction();
  await deferEphemeral(interaction);
  await handleInteractionError(interaction, new PermissionError('Yetkiniz yok.'), ctx);

  assert.equal(interaction.calls.edits.length, 1);
  assert.equal(interaction.calls.replies.length, 0);
  assert.equal(interaction.calls.follows.length, 0);
  const embed = embedOf(interaction.calls.edits[0]);
  assert.equal(embed.title, '⚠️ Uyarı');
  assert.equal(embed.description, 'Yetkiniz yok.');
});

test('errorHandler: yanıtlanmış etkileşimde followUp, bilinmeyen hatada teknik detay sızdırmaz', async () => {
  const ctx = makeCtx();
  const interaction = makeInteraction();
  interaction.replied = true;
  await handleInteractionError(interaction, new Error('SQLITE gizli detay'), ctx);

  assert.equal(interaction.calls.follows.length, 1);
  const text = embedText(interaction.calls.follows[0]);
  assert.match(text, /Bir hata oluştu/);
  assert.doesNotMatch(text, /SQLITE|gizli detay/);
});

test('errorHandler: hata kanalına embed gider ve ham mesaj sızmaz', async () => {
  const ctx = makeCtx({ channels: { errorLog: 'err-chan' } });
  const interaction = makeInteraction();
  const err = new TypeError('gizli dosya yolu C:\\prod\\secret.db');
  await handleInteractionError(interaction, err, ctx);

  assert.equal(interaction.calls.replies.length, 1);
  assert.equal(ctx.services.discord.state.messages.length, 1);
  const sent = ctx.services.discord.state.messages[0];
  assert.equal(sent.channelId, 'err-chan');
  const errorText = embedText(sent.payload);
  assert.match(errorText, /TypeError/);
  assert.doesNotMatch(errorText, /gizli dosya yolu/);
  assert.ok(embedOf(sent.payload).footer.text.endsWith('Supervisor'));
});

test('interactionCreate: bilinmeyen slash komutu yanıtsız kalmaz', async () => {
  const ctx = makeCtx();
  ctx.commands = new Map();
  const interaction = makeInteraction({ type: 'command', commandName: 'eski-komut' });
  await interactionCreate.execute({}, ctx, interaction);

  assert.equal(interaction.calls.replies.length, 1);
  assert.equal(interaction.calls.replies[0].ephemeral, true);
  const embed = embedOf(interaction.calls.replies[0]);
  assert.equal(embed.title, '⚠️ Uyarı');
  assert.match(embed.description, /artık kullanılamıyor/);
});

test('interactions: bilinmeyen buton customId’si uyarı embed’i ile yanıtlanır', async () => {
  const ctx = makeCtx();
  ctx.interactionHandlers = new Map();
  const interaction = makeInteraction({ customId: 'eski:islem:123' });
  await handleInteraction(interaction, ctx);

  assert.equal(interaction.calls.replies.length, 1);
  const embed = embedOf(interaction.calls.replies[0]);
  assert.equal(embed.title, '⚠️ Uyarı');
  assert.match(embed.description, /artık kullanılamıyor/);
});

test('interactions: handler hatası errorHandler üzerinden embed ile raporlanır', async () => {
  const ctx = makeCtx();
  ctx.interactionHandlers = new Map([
    [
      'boom',
      async () => {
        throw new ValidationError('Geçersiz istek.');
      },
    ],
  ]);
  const interaction = makeInteraction({ customId: 'boom:1' });
  await handleInteraction(interaction, ctx);

  assert.equal(interaction.calls.replies.length, 1);
  const embed = embedOf(interaction.calls.replies[0]);
  assert.equal(embed.title, '⚠️ Uyarı');
  assert.equal(embed.description, 'Geçersiz istek.');
});

// --- Komut stabilizasyonu ---

test('izin: parseDate takvim tarihlerini doğrular', () => {
  assert.deepEqual(leaveCmd.parseDate('2026-12-31'), { y: 2026, mo: 12, d: 31 });
  assert.deepEqual(leaveCmd.parseDate('29.02.2028'), { y: 2028, mo: 2, d: 29 });
  assert.equal(leaveCmd.parseDate('31.02.2026'), null);
  assert.equal(leaveCmd.parseDate('2026-13-01'), null);
  assert.equal(leaveCmd.parseDate('yarın'), null);
});

test('izin: geçersiz takvim tarihi talep oluşturmaz ve router üzerinden uyarı embed’i döner', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.staff.add('staff1');
  ctx.commands = new Map([['izin', leaveCmd]]);
  const interaction = makeInteraction({
    type: 'command',
    commandName: 'izin',
    userId: 'staff1',
    options: {
      subcommand: 'talep',
      strings: { baslangic: '31.02.2026', bitis: '02.03.2026', sebep: 'test' },
    },
  });
  await interactionCreate.execute({}, ctx, interaction);

  const row = ctx.services.db
    .prepare('SELECT COUNT(*) AS c FROM leave_requests WHERE guild_id = ? AND user_id = ?')
    .get(ctx.config.guild.id, 'staff1');
  assert.equal(row.c, 0);
  assert.equal(interaction.calls.replies.length, 1);
  assert.match(embedText(interaction.calls.replies[0]), /Tarih formatı geçersiz/);
});

test('izin: deferred talep hatası editReply ile uyarı embed’i olur', async () => {
  const ctx = makeCtx({ leave: { enabled: true, minDays: 1, maxDays: 3 } });
  ctx.services.discord.state.staff.add('staff1');
  ctx.commands = new Map([['izin', leaveCmd]]);
  const startKey = addDays(dateKey(Date.now() + 3 * 86400000, ctx.config.timezone), 0);
  const endKey = addDays(startKey, 10);
  const interaction = makeInteraction({
    type: 'command',
    commandName: 'izin',
    userId: 'staff1',
    options: {
      subcommand: 'talep',
      strings: { baslangic: startKey, bitis: endKey, sebep: 'uzun izin' },
    },
  });
  await interactionCreate.execute({}, ctx, interaction);

  assert.equal(interaction.calls.defers.length, 1);
  assert.equal(interaction.calls.edits.length, 1);
  assert.match(embedText(interaction.calls.edits[0]), /gün arasında olmalıdır/);
});

test('izin: sebep 300 karakteri aşarsa doğrulama hatası verir', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.staff.add('staff1');
  const startKey = dateKey(Date.now() + 3 * 86400000, ctx.config.timezone);
  const endKey = addDays(startKey, 1);
  const interaction = makeInteraction({
    userId: 'staff1',
    options: {
      subcommand: 'talep',
      strings: { baslangic: startKey, bitis: endKey, sebep: 'a'.repeat(301) },
    },
  });
  await assert.rejects(
    () => leaveCmd.execute(interaction, ctx),
    (err) => err instanceof ValidationError && /300/.test(err.message),
  );
});

test('puan-ekle: uzun sebep log embed’inde 1024 karaktere kısaltılır', async () => {
  const ctx = makeCtx({ channels: { pointLog: 'point-log' } });
  ctx.services.discord.state.admin.add('admin1');
  const interaction = makeInteraction({
    userId: 'admin1',
    options: {
      users: { kullanici: { id: 'u1' } },
      integers: { miktar: 10 },
      strings: { sebep: 'x'.repeat(1500) },
    },
  });
  await addCmd.execute(interaction, ctx);

  assert.equal(interaction.calls.defers.length, 1);
  assert.equal(interaction.calls.edits.length, 1);
  assert.match(embedText(interaction.calls.edits[0]), /\+10/);
  const logMessage = ctx.services.discord.state.messages.find((m) => m.channelId === 'point-log');
  assert.ok(logMessage);
  const reasonField = embedOf(logMessage.payload).fields.find((f) => f.name.includes('Sebep'));
  assert.equal(reasonField.value.length, 1024);
  assert.ok(reasonField.value.endsWith('…'));
});

test('puan-ekle/puan-sil: boş sebep defer etmeden reddedilir', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  for (const cmd of [addCmd, removeCmd]) {
    const interaction = makeInteraction({
      userId: 'admin1',
      options: {
        users: { kullanici: { id: 'u1' } },
        integers: { miktar: 5 },
        strings: { sebep: '   ' },
      },
    });
    await assert.rejects(
      () => cmd.execute(interaction, ctx),
      (err) => err instanceof ValidationError && /Sebep boş/.test(err.message),
    );
    assert.equal(interaction.calls.defers.length, 0);
  }
});

test('gorev: sistem kapalıyken uyarı embed’i döner', async () => {
  const ctx = makeCtx({ quests: { enabled: false } });
  const interaction = makeInteraction();
  await questCmd.execute(interaction, ctx);
  assert.equal(interaction.calls.replies.length, 1);
  const embed = embedOf(interaction.calls.replies[0]);
  assert.equal(embed.title, '⚠️ Uyarı');
  assert.match(embed.description, /kapalı/);
});

test('yetkili-panel: deferred hata editReply ile uyarı embed’i olur', async () => {
  const ctx = makeCtx({ channels: { panel: 'panel-chan' } });
  ctx.services.discord.state.manager.add('manager1');
  delete ctx.services.discord.sendMessage;
  ctx.commands = new Map([['yetkili-panel', panelCmd]]);
  const interaction = makeInteraction({
    type: 'command',
    commandName: 'yetkili-panel',
    userId: 'manager1',
  });
  await interactionCreate.execute({}, ctx, interaction);

  assert.equal(interaction.calls.defers.length, 1);
  assert.equal(interaction.calls.edits.length, 1);
  assert.match(embedText(interaction.calls.edits[0]), /erişimi/);
});

test('rutbe-senkron: tek kullanıcı hatası diğerlerini düşürmez ve raporlanır', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.admin.add('admin1');
  ctx.services.discord.state.staff.add('bad1');
  ctx.services.discord.state.staff.add('staff1');
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'staff1',
    amount: 150,
    category: 'manual_bonus',
    refKey: 'rank-sync-partial',
  });
  const originalSync = ctx.services.rank.sync.bind(ctx.services.rank);
  ctx.services.rank.sync = async (guildId, userId, opts) => {
    if (userId === 'bad1') throw new Error('rol API hatası');
    return originalSync(guildId, userId, opts);
  };
  const interaction = makeInteraction({ userId: 'admin1' });
  await rankSyncCmd.execute(interaction, ctx);

  assert.equal(interaction.calls.edits.length, 1);
  const text = embedText(interaction.calls.edits[0]);
  assert.match(text, /1 rütbe güncellendi/);
  assert.match(text, /1 yetkili atlandı/);
  assert.equal(ctx.services.xp.getMember(gid, 'staff1').rank_index, 1);
});

test('stat-sifirla: iptal butonu kullanıcı ID’sine bağlıdır', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.admin.add('admin1');
  const interaction = makeInteraction({
    userId: 'admin1',
    options: { subcommand: 'sunucu' },
  });
  await resetCmd.execute(interaction, ctx);
  const row = interaction.calls.replies[0].components[0].toJSON();
  const cancelId = row.components[1].custom_id;
  const confirmId = row.components[0].custom_id;
  assert.match(cancelId, /^reset:cancel:[^:]+:admin1$/);
  assert.match(confirmId, /^reset:confirm:[^:]+:admin1:guild:$/);
});

// --- Etkileşim handler stabilizasyonu ---

test('leave handler: yetkisiz/geçersiz istekler uyarı embed’i alır', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.manager.add('manager1');

  const nonManager = makeInteraction({ userId: 'user1' });
  await leaveHandler(nonManager, ctx, ['leave', 'approve', '1']);
  assert.match(embedText(nonManager.calls.replies[0]), /yetkiniz bulunmuyor/);

  const invalid = makeInteraction({ userId: 'manager1' });
  await leaveHandler(invalid, ctx, ['leave', 'approve', 'abc']);
  assert.match(embedText(invalid.calls.replies[0]), /Geçersiz izin işlemi/);

  const missing = makeInteraction({ userId: 'manager1' });
  await leaveHandler(missing, ctx, ['leave', 'approve', '999']);
  assert.match(embedText(missing.calls.replies[0]), /bulunamadı/);
});

test('leave handler: eşzamanlı iki onaydan yalnızca biri işlem uygular', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  const now = Date.now();
  const req = ctx.services.leave.request(
    gid,
    'staff1',
    now + 86400000,
    now + 3 * 86400000,
    'test',
    now,
  );
  ctx.services.discord.state.manager.add('m1');
  ctx.services.discord.state.manager.add('m2');

  const i1 = makeInteraction({ userId: 'm1' });
  const i2 = makeInteraction({ userId: 'm2' });
  const args = ['leave', 'approve', String(req.id)];
  await Promise.all([leaveHandler(i1, ctx, args), leaveHandler(i2, ctx, args)]);

  const updates = i1.calls.updates.length + i2.calls.updates.length;
  const replies = i1.calls.replies.length + i2.calls.replies.length;
  assert.equal(updates, 1);
  assert.equal(replies, 1);
  assert.equal(ctx.services.leave.get(gid, req.id).status, 'approved');
  assert.equal(ctx.services.discord.state.dms.length, 1);
  const warning = i1.calls.replies[0] || i2.calls.replies[0];
  assert.match(embedText(warning), /zaten işlenmiş/);
});

test('panel handler: bilinmeyen işlem ve etkinlik preset’i uyarı döner', async () => {
  const ctx = makeCtx();
  ctx.services.discord.state.manager.add('manager1');
  const i1 = makeInteraction({ userId: 'manager1' });
  await panelHandler(i1, ctx, ['panel', 'bilinmeyen']);
  assert.match(embedText(i1.calls.replies[0]), /Bilinmeyen panel işlemi/);

  const i2 = makeInteraction({ userId: 'manager1' });
  await panelHandler(i2, ctx, ['panel', 'event', 'yok']);
  assert.match(embedText(i2.calls.replies[0]), /Bilinmeyen etkinlik/);

  const i3 = makeInteraction({ userId: 'user1' });
  await panelHandler(i3, ctx, ['panel', 'refresh']);
  assert.match(embedText(i3.calls.replies[0]), /yetkiniz bulunmuyor/);
});

test('reset handler: yalnızca davet eden onaylayabilir/iptal edebilir, onay tek kullanımlıktır', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.admin.add('admin1');
  ctx.services.discord.state.admin.add('admin2');
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'target1',
    amount: 10,
    category: 'manual_bonus',
    refKey: 'reset-handler-seed',
  });

  const calls = { count: 0 };
  const original = ctx.services.reset.resetUser.bind(ctx.services.reset);
  ctx.services.reset.resetUser = async (...args) => {
    calls.count += 1;
    return original(...args);
  };
  const nonce = `n-${Date.now()}-${++seq}`;
  const args = ['reset', 'confirm', nonce, 'admin1', 'user', 'target1'];

  const wrongUser = makeInteraction({ userId: 'admin2' });
  await resetHandler(wrongUser, ctx, args);
  assert.match(embedText(wrongUser.calls.replies[0]), /yalnızca komutu kullanan/);
  assert.equal(calls.count, 0);

  const badScope = makeInteraction({ userId: 'admin1' });
  await resetHandler(badScope, ctx, ['reset', 'confirm', `b-${nonce}`, 'admin1', 'weird', '']);
  assert.match(embedText(badScope.calls.replies[0]), /Geçersiz sıfırlama/);

  const ok = makeInteraction({ userId: 'admin1' });
  await resetHandler(ok, ctx, args);
  assert.equal(ok.calls.updates.length, 1);
  assert.match(embedText(ok.calls.updates[0]), /Sıfırlama Tamamlandı/);
  assert.equal(calls.count, 1);

  const again = makeInteraction({ userId: 'admin1' });
  await resetHandler(again, ctx, args);
  assert.match(embedText(again.calls.replies[0]), /zaten kullanıldı/);
  assert.equal(calls.count, 1);

  const cancelOther = makeInteraction({ userId: 'admin2' });
  await resetHandler(cancelOther, ctx, ['reset', 'cancel', nonce, 'admin1']);
  assert.match(embedText(cancelOther.calls.replies[0]), /yalnızca komutu kullanan/);

  const cancelOwn = makeInteraction({ userId: 'admin1' });
  await resetHandler(cancelOwn, ctx, ['reset', 'cancel', nonce, 'admin1']);
  assert.equal(cancelOwn.calls.updates.length, 1);
  assert.match(embedText(cancelOwn.calls.updates[0]), /İptal Edildi/);
});

test('servis bildirimleri marka footer’lı embed gönderir', async () => {
  const ctx = makeCtx({
    channels: {
      achievementLog: 'ach-chan',
      inactivityLog: 'inact-chan',
      promotionLog: 'promo-chan',
      weeklyLog: 'weekly-chan',
    },
  });
  const gid = ctx.config.guild.id;
  await ctx.services.achievement._announce(gid, 'u1', { label: 'İlk', description: 'Açıklama' });
  await ctx.services.inactivity._report('daily', [
    { userId: 'u1', stage: 'warn', inactiveDays: 3 },
  ]);
  await ctx.services.rank._announcePromotion('u1', { label: 'Usta' }, 'mid');
  await ctx.services.rank._announceDemotion(
    'u1',
    { label: 'Usta' },
    { label: 'Yetkili' },
    'admin1',
  );
  await ctx.services.weeklyStaff._announce(
    gid,
    {
      userId: 'u1',
      points: 10,
      registrations: 1,
      validInvites: 2,
      voiceSeconds: 3600,
      messages: 5,
    },
    'w',
  );
  await ctx.services.weeklyStaff._announceEmpty(gid, 'w');

  const messages = ctx.services.discord.state.messages;
  assert.equal(messages.length, 6);
  for (const message of messages) {
    const embed = embedOf(message.payload);
    assert.ok(embed, 'servis bildirimi embed içermeli');
    assert.ok(embed.title);
    assert.ok(embed.footer.text.endsWith('Supervisor'));
    assert.equal(message.payload.content, undefined);
  }
});

test('top handler: aralık dışı sayfa ilk sayfayı gösterir; stat handler hedef yoksa kullanıcıyı kullanır', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('u1');
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 20,
    category: 'manual_bonus',
    refKey: 'handler-top-1',
  });

  const topInteraction = makeInteraction({ userId: 'u1' });
  await topHandler(topInteraction, ctx, ['top', 'page', 'genel', 'all', '999']);
  assert.equal(topInteraction.calls.updates.length, 1);
  assert.match(embedText(topInteraction.calls.updates[0]), /Sayfa 1/);
  assert.match(embedText(topInteraction.calls.updates[0]), /<@u1>/);

  const statInteraction = makeInteraction({ userId: 'u1' });
  await statHandler(statInteraction, ctx, ['stat', 'filter', 'all']);
  assert.equal(statInteraction.calls.updates.length, 1);
  const embed = embedOf(statInteraction.calls.updates[0]);
  assert.equal(embed.author.name, 'User');
  assert.ok(embed.fields.some((f) => f.name.includes('Kırılım')));
});
