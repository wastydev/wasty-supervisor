// Saat dilimi bilinçli zaman yardımcıları.
// Tüm zaman damgaları epoch milisaniye (UTC) olarak saklanır; gün/hafta sınırları
// config.timezone değerine göre hesaplanır.

const DAY_MS = 86400000;
const WEEKDAY_INDEX = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };

function pad(n) {
  return String(n).padStart(2, '0');
}

// Bir zaman damgasının verilen saat dilimindeki duvar saati parçalarını döner.
export function zonedParts(ts, tz) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const raw = Object.fromEntries(fmt.formatToParts(ts).map((p) => [p.type, p.value]));
  return {
    y: Number(raw.year),
    m: Number(raw.month),
    d: Number(raw.day),
    h: Number(raw.hour),
    min: Number(raw.minute),
    s: Number(raw.second),
    weekday: WEEKDAY_INDEX[raw.weekday.toLowerCase()],
  };
}

// ts anında yerel saat UTC'den kaç ms ileridedir (doğu pozitif).
function tzOffsetMs(ts, tz) {
  const p = zonedParts(ts, tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return asUtc - ts;
}

// Belirli bir duvar saati değerini UTC epoch'a çevirir.
export function wallClockToUtc(y, m, d, h, min, s, tz) {
  const naive = Date.UTC(y, m - 1, d, h, min, s);
  return naive - tzOffsetMs(naive, tz);
}

// Yerel gece yarısının epoch ms değeri.
export function dayStartMs(ts, tz) {
  const p = zonedParts(ts, tz);
  return wallClockToUtc(p.y, p.m, p.d, 0, 0, 0, tz);
}

// Yerel hafta başının (Pazartesi 00:00) epoch ms değeri.
export function weekStartMs(ts, tz) {
  const start = dayStartMs(ts, tz);
  const p = zonedParts(start, tz);
  return start - p.weekday * DAY_MS;
}

// 'YYYY-MM-DD' yerel tarih anahtarı.
export function dateKey(ts, tz) {
  const p = zonedParts(ts, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

// Haftayı temsil eden anahtar: haftanın Pazartesi gününün tarih anahtarı.
export function weekKey(ts, tz) {
  return dateKey(weekStartMs(ts, tz), tz);
}

// Verilen periyot için [start, end) epoch ms aralığı.
export function periodRange(period, ts, tz) {
  if (period === 'daily') {
    const start = dayStartMs(ts, tz);
    return { start, end: start + DAY_MS };
  }
  if (period === 'weekly') {
    const start = weekStartMs(ts, tz);
    return { start, end: start + 7 * DAY_MS };
  }
  return { start: 0, end: Number.MAX_SAFE_INTEGER };
}

// İki yerel tarih anahtarı arasındaki gün farkı (b - a).
export function daysBetween(a, b) {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const aUtc = Date.UTC(ay, am - 1, ad);
  const bUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((bUtc - aUtc) / DAY_MS);
}

// Tarih anahtarına gün ekler, yeni anahtar döner.
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d) + n * DAY_MS;
  const date = new Date(utc);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}
