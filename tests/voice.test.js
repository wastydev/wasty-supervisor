import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';
import { isEligibleSnapshot, computeVoiceAward } from '../src/services/voiceLogic.js';

const T0 = 1700000000000;

const baseRules = {
  afkChannelId: 'afk',
  excludedChannelIds: ['excl'],
  excludedCategoryIds: ['catExcl'],
  ignoreSelfDeaf: true,
  ignoreServerDeaf: true,
  ignoreSelfMute: false,
  requireCompany: false,
  companyCount: 1,
};

const eligibleSnap = {
  channelId: 'c1',
  categoryId: null,
  selfDeaf: false,
  serverDeaf: false,
  selfMute: false,
};

test('isEligibleSnapshot: uygun durum kabul edilir', () => {
  assert.equal(isEligibleSnapshot(eligibleSnap, baseRules), true);
});

test('isEligibleSnapshot: AFK/hariç kanal/kategori reddedilir', () => {
  assert.equal(isEligibleSnapshot({ ...eligibleSnap, channelId: 'afk' }, baseRules), false);
  assert.equal(isEligibleSnapshot({ ...eligibleSnap, channelId: 'excl' }, baseRules), false);
  assert.equal(isEligibleSnapshot({ ...eligibleSnap, categoryId: 'catExcl' }, baseRules), false);
});

test('isEligibleSnapshot: sağırlaştırılmış kullanıcı reddedilir', () => {
  assert.equal(isEligibleSnapshot({ ...eligibleSnap, selfDeaf: true }, baseRules), false);
  assert.equal(isEligibleSnapshot({ ...eligibleSnap, serverDeaf: true }, baseRules), false);
});

test('isEligibleSnapshot: tek başına kalma (requireCompany) reddedilir', () => {
  const rules = { ...baseRules, requireCompany: true, companyCount: 0 };
  assert.equal(isEligibleSnapshot(eligibleSnap, rules), false);
  assert.equal(isEligibleSnapshot(eligibleSnap, { ...rules, companyCount: 1 }), true);
});

test('computeVoiceAward: dakika başına puan ve min süre', () => {
  assert.equal(computeVoiceAward(60, 1, 1, 0), 1);
  assert.equal(computeVoiceAward(120, 2, 1, 0), 4);
  assert.equal(computeVoiceAward(30, 1, 1, 60), 0); // min süre altı
  assert.equal(computeVoiceAward(90, 1, 1, 60), 1);
});

test('voiceService.flush: 60 sn uygun süre 1 puan kazandırır', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.voice.startSession(gid, 'u1', 'c1', null, T0);
  ctx.services.voice.flush(gid, 'u1', eligibleSnap, T0 + 60000);
  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 1);
});

test('voiceService.flush: sağır kullanıcı puan kazanmaz', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.voice.startSession(gid, 'u1', 'c1', null, T0);
  ctx.services.voice.flush(gid, 'u1', { ...eligibleSnap, selfDeaf: true }, T0 + 60000);
  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 0);
});

test('voiceService: etkinlik çarpanı değişince segment bölünür', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;

  ctx.services.voice.startSession(gid, 'u1', 'c1', null, T0);
  // 2x etkinlik başlat
  ctx.services.event.startEvent({ label: '2x', multiplier: 2, durationHours: 1, now: T0 + 1000 });

  // İlk flush: eski çarpan (1x) ile 60 sn -> 1 puan, sonra yeni segment (2x)
  ctx.services.voice.flush(gid, 'u1', eligibleSnap, T0 + 60000);
  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 1);

  // İkinci flush: 2x çarpanla 60 sn -> 2 puan
  ctx.services.voice.flush(gid, 'u1', eligibleSnap, T0 + 120000);
  assert.equal(ctx.services.xp.getMember(gid, 'u1').points, 3);
});

test('voiceService.onStateUpdate: kanal değişimi segmenti kapatır/açar', () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.voice.onStateUpdate(gid, 'u1', { channelId: null }, { channelId: 'c1' }, T0);
  const open1 = ctx.services.voice._openSegment(gid, 'u1');
  assert.ok(open1);

  ctx.services.voice.onStateUpdate(gid, 'u1', { channelId: 'c1' }, { channelId: 'c2' }, T0 + 60000);
  const open2 = ctx.services.voice._openSegment(gid, 'u1');
  assert.equal(open2.channel_id, 'c2');
});
