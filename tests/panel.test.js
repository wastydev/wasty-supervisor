import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';

function setupPanel(ctx) {
  ctx.services.panel.renderer = { render: () => ({ content: null, embeds: [], components: [] }) };
}

test('panel: buildData yetkili ve ses sayılarını hesaplar', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('u1');
  ctx.services.discord.state.voiceStates = [
    { userId: 'u1', channelId: 'c1', deaf: false, selfDeaf: false },
  ];

  const data = ctx.services.panel.buildData(gid, { page: 0, now: Date.now() });
  assert.equal(data.counts.staff, 1);
  assert.equal(data.counts.voice, 1);
});

test('panel: imza içerik değişince farklılaşır', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  setupPanel(ctx);

  const sig1 = ctx.services.panel.computeSignature(ctx.services.panel.buildData(gid, { page: 0 }));
  ctx.services.event.startEvent({ label: '2x', multiplier: 2, durationHours: 1 });
  const sig2 = ctx.services.panel.computeSignature(ctx.services.panel.buildData(gid, { page: 0 }));
  assert.notEqual(sig1, sig2);
});

test('panel: refresh içerik değişmediyse edit atmaz (hash optimizasyonu)', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  setupPanel(ctx);

  await ctx.services.panel.createOrUpdate(gid, 'chan1', Date.now());
  assert.equal(ctx.services.discord.state.edits.length, 0); // ilk oluşturma sendMessage

  const r1 = await ctx.services.panel.refresh(gid, Date.now());
  assert.equal(r1.edited, false);
  assert.equal(r1.reason, 'unchanged');
  assert.equal(ctx.services.discord.state.edits.length, 0);
});

test('panel: refresh etkinlik değişince edit atar', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  setupPanel(ctx);

  await ctx.services.panel.createOrUpdate(gid, 'chan1', Date.now());
  ctx.services.event.startEvent({ label: '2x', multiplier: 2, durationHours: 1 });

  const r = await ctx.services.panel.refresh(gid, Date.now());
  assert.equal(r.edited, true);
  assert.equal(ctx.services.discord.state.edits.length, 1);

  const r2 = await ctx.services.panel.refresh(gid, Date.now());
  assert.equal(r2.edited, false);
  assert.equal(ctx.services.discord.state.edits.length, 1);
});

test('panel: mevcut mesaj varken editMessage null + sendMessage null => createOrUpdate null döner, hash korunur', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.panel.renderer = { render: () => ({ content: null, embeds: [], components: [] }) };

  const first = await ctx.services.panel.createOrUpdate(gid, 'chan1', Date.now());
  assert.ok(first);
  const oldHash = ctx.services.panel._get('panel.hash');
  const oldMessage = ctx.services.panel._get('panel.message');
  assert.ok(oldHash);
  assert.ok(oldMessage);

  let editCalls = 0;
  ctx.services.discord.editMessage = async () => {
    editCalls += 1;
    return null;
  };
  let sendCalls = 0;
  ctx.services.discord.sendMessage = async () => {
    sendCalls += 1;
    return null;
  };

  const sig = await ctx.services.panel.createOrUpdate(gid, 'chan1', Date.now());
  assert.equal(sig, null);
  assert.equal(editCalls, 1);
  assert.equal(sendCalls, 1);
  assert.equal(ctx.services.panel._get('panel.hash'), oldHash);
  assert.equal(ctx.services.panel._get('panel.message'), oldMessage);
  assert.equal(ctx.services.discord.state.messages.length, 1);
});

test('panel: mevcut mesaj varken editMessage null + sendMessage başarılı yeni mesaj => yeni panel.message kaydedilir, hash güncellenir, signature döner', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.panel.renderer = { render: () => ({ content: null, embeds: [], components: [] }) };

  const first = await ctx.services.panel.createOrUpdate(gid, 'chan1', Date.now());
  assert.ok(first);

  let editCalls = 0;
  ctx.services.discord.editMessage = async () => {
    editCalls += 1;
    return null;
  };
  let sendCalls = 0;
  ctx.services.discord.sendMessage = async (_channelId, _payload) => {
    sendCalls += 1;
    return { id: 'msgYeni' };
  };

  const sig = await ctx.services.panel.createOrUpdate(gid, 'chan1', Date.now());
  assert.ok(sig);
  assert.equal(editCalls, 1);
  assert.equal(sendCalls, 1);
  assert.equal(ctx.services.panel._get('panel.message'), 'msgYeni');
  assert.equal(ctx.services.panel._get('panel.hash'), sig);
  const pinned = ctx.services.discord.state.pins.some((m) => m && m.id === 'msgYeni');
  assert.ok(pinned);
});

test('panel: messageId yokken sendMessage metodu yoksa => null döner, hash yazılmaz', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.panel.renderer = { render: () => ({ content: null, embeds: [], components: [] }) };

  delete ctx.services.discord.sendMessage;

  const sig = await ctx.services.panel.createOrUpdate(gid, 'chan1', Date.now());
  assert.equal(sig, null);
  assert.equal(ctx.services.panel._get('panel.hash'), null);
  assert.equal(ctx.services.panel._get('panel.message'), null);
});
