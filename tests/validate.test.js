import test from 'node:test';
import assert from 'node:assert/strict';

import { baseConfig, mergeConfig } from './helpers.js';
import { validateConfig } from '../src/core/validate.js';

function errorsOf(cfg) {
  return validateConfig(cfg).filter((issue) => issue.level === 'error');
}

function hasError(cfg, pattern) {
  return errorsOf(cfg).some((issue) => pattern.test(issue.message));
}

test('validateConfig: geçerli temel yapılandırma hata üretmez', () => {
  assert.deepEqual(errorsOf(baseConfig()), []);
});

test('validateConfig: leave gün sınırları ve sırası', () => {
  const reversed = mergeConfig(baseConfig(), {
    leave: { enabled: true, minDays: 5, maxDays: 2 },
  });
  assert.ok(hasError(reversed, /config\.leave/));

  const zero = mergeConfig(baseConfig(), {
    leave: { enabled: true, minDays: 0, maxDays: 2 },
  });
  assert.ok(hasError(zero, /config\.leave\.minDays/));
});

test('validateConfig: inactivity eşikleri, modu ve saat alanları', () => {
  const order = mergeConfig(baseConfig(), {
    inactivity: { warnAfterDays: 9, criticalAfterDays: 7 },
  });
  assert.ok(hasError(order, /config\.inactivity\.warnAfterDays/));

  const mode = mergeConfig(baseConfig(), { inactivity: { mode: 'boom' } });
  assert.ok(hasError(mode, /config\.inactivity\.mode/));

  const hour = mergeConfig(baseConfig(), { inactivity: { dailyHour: 24 } });
  assert.ok(hasError(hour, /config\.inactivity\.dailyHour/));
});

test('validateConfig: quests sayıları, metrikleri ve anahtarları', () => {
  const tooMany = mergeConfig(baseConfig(), { quests: { dailyCount: 9 } });
  assert.ok(hasError(tooMany, /config\.quests\.dailyCount/));

  const badMetric = mergeConfig(baseConfig(), {
    quests: {
      dailyCount: 1,
      templates: {
        daily: [{ key: 'x', label: 'x', metric: 'bogus', target: 1, rewardPoints: 1 }],
      },
    },
  });
  assert.ok(hasError(badMetric, /metric/));

  const badTarget = mergeConfig(baseConfig(), {
    quests: {
      dailyCount: 1,
      templates: {
        daily: [{ key: 'x', label: 'x', metric: 'messages', target: 0, rewardPoints: 1 }],
      },
    },
  });
  assert.ok(hasError(badTarget, /target/));

  const duplicateKey = mergeConfig(baseConfig(), {
    quests: {
      dailyCount: 2,
      templates: {
        daily: [
          { key: 'dup', label: 'a', metric: 'messages', target: 1, rewardPoints: 1 },
          { key: 'dup', label: 'b', metric: 'messages', target: 1, rewardPoints: 1 },
        ],
      },
    },
  });
  assert.ok(hasError(duplicateKey, /anahtar/));

  const shield = mergeConfig(baseConfig(), { quests: { streak: { shieldEvery: 0 } } });
  assert.ok(hasError(shield, /shieldEvery/));
});

test('validateConfig: xp katsayıları ve çarpanlar', () => {
  const heartbeat = mergeConfig(baseConfig(), { xp: { voice: { heartbeatSeconds: 0 } } });
  assert.ok(hasError(heartbeat, /heartbeatSeconds/));

  const multiplier = mergeConfig(baseConfig(), {
    xp: { voice: { categoryMultipliers: { cat1: -1 } } },
  });
  assert.ok(hasError(multiplier, /categoryMultipliers/));

  const cooldown = mergeConfig(baseConfig(), { xp: { message: { cooldownSeconds: -1 } } });
  assert.ok(hasError(cooldown, /cooldownSeconds/));
});

test('validateConfig: etkinlik, panel, yedek ve haftalık yetkili alanları', () => {
  const eventDuration = mergeConfig(baseConfig(), {
    events: { presets: [{ key: 'x', label: 'x', multiplier: 1.5, durationHours: 0 }] },
  });
  assert.ok(hasError(eventDuration, /durationHours/));

  const appliesTo = mergeConfig(baseConfig(), { events: { appliesTo: ['voice', 'bogus'] } });
  assert.ok(hasError(appliesTo, /appliesTo/));

  const refresh = mergeConfig(baseConfig(), { panel: { refreshIntervalMs: 500 } });
  assert.ok(hasError(refresh, /refreshIntervalMs/));

  const pageSize = mergeConfig(baseConfig(), { panel: { pageSize: 0 } });
  assert.ok(hasError(pageSize, /pageSize/));

  const retention = mergeConfig(baseConfig(), { backup: { retentionCount: 0 } });
  assert.ok(hasError(retention, /retentionCount/));

  const weeklyHour = mergeConfig(baseConfig(), { weeklyStaff: { hour: 25 } });
  assert.ok(hasError(weeklyHour, /config\.weeklyStaff\.hour/));
});

test('validateConfig: ops ayarları (izin kotası, tekrarlayan etkinlik, digest, retention)', () => {
  const quota = mergeConfig(baseConfig(), { leave: { yearlyQuotaDays: -1 } });
  assert.ok(hasError(quota, /yearlyQuotaDays/));

  const recurringMultiplier = mergeConfig(baseConfig(), {
    events: {
      recurring: [{ key: 'r1', label: 'x', multiplier: 11, day: 6, hour: 12, durationHours: 24 }],
    },
  });
  assert.ok(hasError(recurringMultiplier, /recurring/));

  const recurringDay = mergeConfig(baseConfig(), {
    events: {
      recurring: [{ key: 'r1', label: 'x', multiplier: 2, day: 9, hour: 12, durationHours: 24 }],
    },
  });
  assert.ok(hasError(recurringDay, /recurring/));

  const recurringDup = mergeConfig(baseConfig(), {
    events: {
      recurring: [
        { key: 'r1', label: 'x', multiplier: 2, day: 6, hour: 12, durationHours: 24 },
        { key: 'r1', label: 'y', multiplier: 2, day: 0, hour: 12, durationHours: 12 },
      ],
    },
  });
  assert.ok(hasError(recurringDup, /recurring/));

  const digestHour = mergeConfig(baseConfig(), { digest: { hour: 24 } });
  assert.ok(hasError(digestHour, /config\.digest\.hour/));

  const retention = mergeConfig(baseConfig(), { retention: { auditLogDays: -5 } });
  assert.ok(hasError(retention, /auditLogDays/));
});

test('validateConfig: geçerli özelleştirmeler hata üretmez', () => {
  const valid = mergeConfig(baseConfig(), {
    inactivity: { mode: 'warn', warnAfterDays: 2, criticalAfterDays: 5 },
    panel: { refreshIntervalMs: 5000, pageSize: 5 },
    quests: { dailyCount: 1, weeklyCount: 1 },
  });
  assert.deepEqual(errorsOf(valid), []);
});
