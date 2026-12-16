import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx, embedOf, embedText } from './helpers.js';
import { wallClockToUtc } from '../src/core/time.js';

const RECURRING = [
  {
    key: 'weekend',
    label: '2x Hafta Sonu',
    multiplier: 2,
    day: 6,
    hour: 0,
    durationHours: 48,
  },
];

test('recurring event: pencere içinde bir kez başlar ve duyurulur', async () => {
  const ctx = makeCtx({
    events: { recurring: RECURRING },
    channels: { digestLog: 'digest-chan' },
  });
  const saturday = wallClockToUtc(2026, 12, 19, 10, 0, 0, ctx.config.timezone);

  const started = await ctx.services.event.runRecurring(saturday);
  assert.equal(started, 1);
  const active = ctx.services.event.getActive(saturday);
  assert.ok(active);
  assert.equal(active.multiplier, 2);
  assert.equal(active.created_by, 'recurring:weekend');

  assert.equal(await ctx.services.event.runRecurring(saturday + 60000), 0);
  const rows = ctx.services.db
    .prepare("SELECT COUNT(*) AS c FROM xp_events WHERE created_by = 'recurring:weekend'")
    .get().c;
  assert.equal(rows, 1);

  assert.equal(ctx.services.discord.state.messages.length, 1);
  const msg = ctx.services.discord.state.messages[0];
  assert.equal(msg.channelId, 'digest-chan');
  assert.match(embedOf(msg.payload).title, /Etkinlik Başladı/);
  assert.match(embedText(msg.payload), /2x Hafta Sonu/);
});

test('recurring event: pencere dışında başlamaz, aktif etkinliği ezmez', async () => {
  const ctx = makeCtx({ events: { recurring: RECURRING } });
  const wednesday = wallClockToUtc(2026, 12, 16, 12, 0, 0, ctx.config.timezone);
  assert.equal(await ctx.services.event.runRecurring(wednesday), 0);
  assert.equal(ctx.services.event.getActive(wednesday), null);

  const saturday = wallClockToUtc(2026, 12, 19, 10, 0, 0, ctx.config.timezone);
  ctx.services.event.startEvent({
    label: 'Manuel',
    multiplier: 1.5,
    durationHours: 24,
    createdBy: 'admin1',
    now: saturday,
  });
  assert.equal(await ctx.services.event.runRecurring(saturday), 0);
  const active = ctx.services.event.getActive(saturday);
  assert.equal(active.label, 'Manuel');
});
