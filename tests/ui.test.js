import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BRAND,
  COLORS,
  baseEmbed,
  errorEmbed,
  field,
  infoEmbed,
  successEmbed,
  truncate,
  warningEmbed,
} from '../src/ui/embeds.js';
import { renderGorev, renderStat, renderTop } from '../src/ui/views.js';
import { render as renderPanel } from '../src/ui/panelRenderer.js';
import { makeCtx } from './helpers.js';

test('embeds: baseEmbed marka footer’ı, zaman damgası ve güvenli alanları ekler', () => {
  const long = 'x'.repeat(1500);
  const embed = baseEmbed({
    title: 'T'.repeat(400),
    description: 'D'.repeat(5000),
    footer: 'Periyot: Günlük',
    fields: [{ name: 'Boş', value: '' }, field('Uzun', long)],
  }).toJSON();

  assert.equal(embed.footer.text, `Periyot: Günlük • ${BRAND}`);
  assert.ok(embed.timestamp);
  assert.equal(embed.title.length, 256);
  assert.equal(embed.description.length, 4096);
  assert.equal(embed.fields[0].value, '—');
  assert.equal(embed.fields[1].value.length, 1024);
  assert.ok(embed.fields[1].value.endsWith('…'));
});

test('embeds: varyant yardımcıları doğru renk ve başlık üretir, başlık override edilebilir', () => {
  const ok = successEmbed('Kaydedildi').toJSON();
  assert.equal(ok.color, COLORS.success);
  assert.equal(ok.title, '✅ Başarılı');
  assert.equal(ok.description, 'Kaydedildi');
  assert.equal(ok.footer.text, BRAND);

  const err = errorEmbed('Boom', { title: 'Özel Hata' }).toJSON();
  assert.equal(err.color, COLORS.danger);
  assert.equal(err.title, 'Özel Hata');

  assert.equal(warningEmbed('Dikkat').toJSON().color, COLORS.warning);
  assert.equal(infoEmbed('Bilgi').toJSON().title, 'ℹ️ Bilgi');
});

test('embeds: truncate ve field sınır değerlerini korur', () => {
  assert.equal(truncate('abc', 3), 'abc');
  assert.equal(truncate('abcd', 3), 'ab…');
  assert.equal(truncate('abc', 0), '');
  assert.equal(truncate(null, 5), '');
  const f = field('Ad', 'x'.repeat(1200), true);
  assert.equal(f.value.length, 1024);
  assert.equal(f.inline, true);
  assert.deepEqual(field('Ad', '   '), { name: 'Ad', value: '—', inline: false });
});

test('views: renderStat marka footer’lı, alanlı istatistik embed’i üretir', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.xp.applyChange({
    guildId: gid,
    userId: 'u1',
    amount: 120,
    category: 'manual_bonus',
    refKey: 'ui-stat-1',
  });
  const { embeds, components } = await renderStat(
    ctx,
    { id: 'u1', username: 'ali', displayName: 'Ali' },
    'all',
  );
  const embed = embeds[0].toJSON();
  assert.match(embed.title, /Yetkili İstatistikleri/);
  assert.equal(embed.footer.text, `Periyot: Tüm Zamanlar • ${BRAND}`);
  assert.ok(embed.fields.some((f) => f.name.includes('Toplam Puan') && f.value.includes('120')));
  assert.ok(embed.fields.some((f) => f.name.includes('Kırılım')));
  assert.equal(components.length, 1);
});

test('views: renderTop aralık dışı sayfada ilk sayfaya döner', async () => {
  const ctx = makeCtx();
  const gid = ctx.config.guild.id;
  ctx.services.discord.state.staff.add('u1');
  ctx.services.discord.state.staff.add('u2');
  for (const [userId, amount, key] of [
    ['u1', 50, 'ui-top-1'],
    ['u2', 30, 'ui-top-2'],
  ]) {
    ctx.services.xp.applyChange({
      guildId: gid,
      userId,
      amount,
      category: 'manual_bonus',
      refKey: key,
    });
  }
  const { embeds, components } = await renderTop(ctx, 'genel', 'all', 99, 'u1');
  const embed = embeds[0].toJSON();
  assert.match(embed.footer.text, /Sayfa 1 •/);
  assert.ok(embed.footer.text.endsWith(BRAND));
  assert.match(embed.description, /<@u1>/);
  assert.match(embed.description, /<@u2>/);
  const prev = components[0].toJSON().components[0];
  assert.equal(prev.disabled, true);
});

test('views: renderGorev marka footer’lı görev embed’i üretir', () => {
  const ctx = makeCtx();
  const { embeds } = renderGorev(ctx, 'u1');
  const embed = embeds[0].toJSON();
  assert.equal(embed.title, '🎯 Görevler & Seri');
  assert.ok(embed.footer.text.endsWith(BRAND));
  assert.ok(embed.footer.text.includes('Günlük:'));
  assert.equal(embed.fields.length, 3);
});

test('panelRenderer: özet, etkinlik ve marka footer’ı ile buton satırları üretir', () => {
  const payload = renderPanel({
    rows: [{ userId: 'u1', status: 'seste', points: 42 }],
    total: 1,
    page: 0,
    totalPages: 1,
    pageSize: 10,
    counts: { staff: 1, voice: 1, leave: 0, passive: 0 },
    event: null,
    presets: [{ key: 'x15', label: '1.5x' }],
  });
  const embed = payload.embeds[0].toJSON();
  assert.equal(embed.title, '🛡️ Canlı Yetkili Paneli');
  assert.match(embed.footer.text, /Sayfa 1\/1 • Toplam 1 yetkili • Supervisor/);
  assert.ok(embed.fields.some((f) => f.name.includes('Özet')));
  assert.ok(embed.description.includes('<@u1>'));
  assert.equal(payload.components.length, 2);
  assert.ok(payload.components.every((r) => r.toJSON().components.length <= 5));
});
