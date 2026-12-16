import test from 'node:test';
import assert from 'node:assert/strict';

import {
  zonedParts,
  dayStartMs,
  weekStartMs,
  dateKey,
  weekKey,
  daysBetween,
  addDays,
  periodRange,
  wallClockToUtc,
} from '../src/core/time.js';

const TZ = 'Europe/Istanbul';

test('zonedParts: UTC anını yerel duvar saatine çevirir', () => {
  const ts = Date.UTC(2026, 11, 16, 0, 0, 0); // 2026-12-16T00:00:00Z
  const p = zonedParts(ts, TZ);
  assert.equal(p.y, 2026);
  assert.equal(p.m, 12);
  assert.equal(p.d, 16);
  assert.equal(p.h, 3); // UTC+3
});

test('dayStartMs: yerel gece yarısını döner', () => {
  const noon = Date.UTC(2026, 11, 16, 12, 0, 0);
  const start = dayStartMs(noon, TZ);
  // Yerel 00:00 = UTC önceki gün 21:00
  assert.equal(start, Date.UTC(2026, 11, 15, 21, 0, 0));
});

test('weekStartMs: Pazartesi 00:00 yerel başlangıcı döner', () => {
  const ts = Date.UTC(2026, 11, 16, 12, 0, 0);
  const start = weekStartMs(ts, TZ);
  const p = zonedParts(start, TZ);
  assert.equal(p.weekday, 0); // Pazartesi
  assert.equal(p.h, 0);
  assert.ok(start <= ts);
});

test('dateKey: YYYY-MM-DD formatı üretir', () => {
  assert.equal(dateKey(Date.UTC(2026, 11, 16, 12, 0, 0), TZ), '2026-12-16');
});

test('weekKey: haftanın Pazartesi tarih anahtarıdır', () => {
  const ts = Date.UTC(2026, 11, 16, 12, 0, 0);
  assert.equal(weekKey(ts, TZ), dateKey(weekStartMs(ts, TZ), TZ));
});

test('daysBetween: iki tarih anahtarı arasındaki gün farkı', () => {
  assert.equal(daysBetween('2026-12-14', '2026-12-16'), 2);
  assert.equal(daysBetween('2026-12-16', '2026-12-16'), 0);
  assert.equal(daysBetween('2026-12-16', '2026-12-14'), -2);
});

test('addDays: tarih anahtarına gün ekler', () => {
  assert.equal(addDays('2026-12-30', 2), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('periodRange: günlük/haftalık/tüm zamanlar aralıkları', () => {
  const ts = Date.UTC(2026, 11, 16, 12, 0, 0);
  const daily = periodRange('daily', ts, TZ);
  assert.equal(daily.end - daily.start, 86400000);

  const weekly = periodRange('weekly', ts, TZ);
  assert.equal(weekly.end - weekly.start, 7 * 86400000);

  const all = periodRange('all', ts, TZ);
  assert.equal(all.start, 0);
});

test('wallClockToUtc: duvar saatini UTC epoch çevirir (round-trip)', () => {
  const utc = wallClockToUtc(2026, 12, 16, 0, 0, 0, TZ);
  const p = zonedParts(utc, TZ);
  assert.equal(p.d, 16);
  assert.equal(p.h, 0);
  assert.equal(p.min, 0);
});
