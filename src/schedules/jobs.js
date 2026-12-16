import { dateKey, weekKey, weekStartMs, addDays, wallClockToUtc } from '../core/time.js';
import { pollExternal } from '../integrations/registrationBridge.js';

// Cron ifadesi üretir: "dk saat gün ay hafta".
// dayOfWeek: 0=Pazar, 1=Pazartesi ... 6=Cumartesi (node-cron ile aynı).
function cronExpr(minute, hour, dayOfWeek) {
  const day = dayOfWeek === undefined || dayOfWeek === null ? '*' : String(dayOfWeek);
  return `${minute} ${hour} * * ${day}`;
}

// Haftanın Pazartesi tabanlı gün ofseti (Pzt=0 ... Paz=6).
function mondayOffset(cronDay) {
  const d = Number.isFinite(Number(cronDay)) ? Number(cronDay) : 1;
  return (((d + 6) % 7) + 7) % 7;
}

function wallClockOnDateKey(key, hour, minute, tz) {
  const [y, m, d] = key.split('-').map(Number);
  return wallClockToUtc(y, m, d, hour, minute, 0, tz);
}

// Belirli hafta günü/saat için "bu çalışma zamanı geçti mi" kontrolü.
function dueWeekly(now, tz, day, hour, minute) {
  const mondayKey = dateKey(weekStartMs(now, tz), tz);
  const targetKey = addDays(mondayKey, mondayOffset(day));
  const target = wallClockOnDateKey(targetKey, hour, minute, tz);
  return now >= target;
}

function dueDaily(now, tz, hour, minute) {
  const todayKey = dateKey(now, tz);
  const target = wallClockOnDateKey(todayKey, hour, minute, tz);
  return now >= target;
}

// Tüm zamanlanmış görevleri kurar.
export function registerJobs(scheduler, ctx) {
  const { config, services } = ctx;
  const guildId = config.guild.id;
  const tz = config.timezone;

  // --- Aralık görevleri (her dakika) ---
  const voiceHeartbeatMs = Math.max(1000, (config.xp?.voice?.heartbeatSeconds || 60) * 1000);
  scheduler.interval(voiceHeartbeatMs, async (now) => {
    services.voice.tick(guildId, now);
  });
  scheduler.interval(60000, async (now) => {
    services.event.runTick(now);
    await services.event.runRecurring?.(now);
  });
  scheduler.interval(60000, async (now) => {
    await services.leave.runTick(guildId, now);
  });
  if (config.panel?.enabled) {
    scheduler.interval(config.panel.refreshIntervalMs || 60000, async (now) => {
      await services.panel.refresh(guildId, now);
    });
  }
  // Harici kayıt botu staging tablosunu işle.
  scheduler.interval(60000, async () => {
    await pollExternal(ctx);
  });
  // Başarısız kalan (pending) terfi kayıtlarını yeniden dene.
  scheduler.interval(300000, async (now) => {
    await services.rank.retryPending(guildId, now);
  });

  // --- Günlük pasiflik radarı ---
  const inc = config.inactivity;
  if (inc.enabled) {
    const dailyExpr = cronExpr(inc.dailyMinute, inc.dailyHour);
    const dailyKey = (now) => `inactivity:${dateKey(now, tz)}`;
    const dailyRun = async (now) => services.inactivity.runDaily(guildId, now);
    scheduler.cron(dailyExpr, { timezone: tz, key: dailyKey }, dailyRun);
    scheduler.catchUp({
      key: dailyKey,
      due: (now) => dueDaily(now, tz, inc.dailyHour, inc.dailyMinute),
      run: dailyRun,
    });

    if (inc.weeklyMinimumPoints) {
      const weeklyExpr = cronExpr(inc.weeklyMinute, inc.weeklyHour, inc.weeklyDay);
      const weeklyKey = (now) => `inactivity-weekly:${weekKey(now, tz)}`;
      const weeklyRun = async (now) => services.inactivity.runWeekly(guildId, now);
      scheduler.cron(weeklyExpr, { timezone: tz, key: weeklyKey }, weeklyRun);
      scheduler.catchUp({
        key: weeklyKey,
        due: (now) => dueWeekly(now, tz, inc.weeklyDay, inc.weeklyHour, inc.weeklyMinute),
        run: weeklyRun,
      });
    }
  }

  // --- Veri saklama / temizlik ---
  const retention = config.retention;
  if (retention?.enabled) {
    const expr = cronExpr(retention.minute, retention.hour);
    const key = (now) => `retention:${dateKey(now, tz)}`;
    const run = async (now) => services.retention.run(guildId, now);
    scheduler.cron(expr, { timezone: tz, key }, run);
    scheduler.catchUp({
      key,
      due: (now) => dueDaily(now, tz, retention.hour, retention.minute),
      run,
    });
  }

  // --- Haftalık denetim özeti ---
  const digest = config.digest;
  if (digest?.enabled) {
    const expr = cronExpr(digest.minute, digest.hour, digest.day);
    const key = (now) => `digest:${weekKey(now, tz)}`;
    const run = async (now) => services.digest.run(guildId, now);
    scheduler.cron(expr, { timezone: tz, key }, run);
    scheduler.catchUp({
      key,
      due: (now) => dueWeekly(now, tz, digest.day, digest.hour, digest.minute),
      run,
    });
  }

  // --- Haftanın yetkilisi ---
  const ws = config.weeklyStaff;
  if (ws.enabled) {
    const expr = cronExpr(ws.minute, ws.hour, ws.day);
    const key = (now) => `weekly-staff:${weekKey(now, tz)}`;
    const run = async (now) => services.weeklyStaff.run(guildId, now);
    scheduler.cron(expr, { timezone: tz, key }, run);
    scheduler.catchUp({
      key,
      due: (now) => dueWeekly(now, tz, ws.day, ws.hour, ws.minute),
      run,
    });
  }

  return scheduler;
}
