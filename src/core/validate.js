// Yapılandırma doğrulaması: bot başlamadan önce açık ve erken hata verir.
// Hatalar (error) botu durdurur, uyarılar (warn) sadece loglanır.

const SNOWFLAKE_RE = /^\d{17,20}$/;

const QUEST_METRICS = new Set([
  'voiceMinutes',
  'messages',
  'validInvites',
  'registrations',
  'points',
]);

const EVENT_TARGETS = new Set(['voice', 'message', 'invite', 'register']);

function isSnowflake(v) {
  return typeof v === 'string' && SNOWFLAKE_RE.test(v);
}

function isNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function inRange(v, min, max) {
  return Number.isInteger(v) && v >= min && v <= max;
}

export function validateConfig(config) {
  const issues = [];
  const err = (message) => issues.push({ level: 'error', message });
  const warn = (message) => issues.push({ level: 'warn', message });

  if (!config.guild || !isSnowflake(config.guild.id)) {
    err('config.guild.id geçerli bir sunucu ID (snowflake) değil.');
  }

  // Saat dilimi doğrulaması.
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: config.timezone }).format();
  } catch {
    err(`config.timezone geçersiz: "${config.timezone}"`);
  }

  // Rütbeler.
  const ranks = config.roles?.ranks || [];
  if (ranks.length === 0) {
    warn('config.roles.ranks boş: terfi sistemi devre dışı.');
  }
  const rankKeys = new Set();
  const rankIds = new Set();
  for (const r of ranks) {
    if (!r.key || rankKeys.has(r.key)) err(`Rütbe anahtarı çift veya eksik: "${r.key}"`);
    rankKeys.add(r.key);
    if (!isSnowflake(r.id)) err(`Rütbe "${r.key}" için geçerli rol ID gerekli.`);
    else if (rankIds.has(r.id)) err(`Rütbe rol ID'si birden fazla rütbede: ${r.id}`);
    rankIds.add(r.id);
    if (typeof r.minPoints !== 'number' || r.minPoints < 0) {
      err(`Rütbe "${r.key}" için geçerli minPoints gerekli.`);
    }
  }

  // Kayıt log ayrıştırıcısı (birincil, varsayılan aktif) + Audit Log yedeği.
  const reg = config.xp?.register;
  if (reg) {
    if (reg.logParser?.enabled) {
      const channelId = reg.logParser.channelId || config.channels?.registerLog;
      if (!isSnowflake(channelId)) {
        err(
          'Kayıt logParser aktif ama geçerli bir kanal ID yok (logParser.channelId veya channels.registerLog).',
        );
      }
      if (!reg.logParser.staffIdPattern || !reg.logParser.memberIdPattern) {
        err('Kayıt logParser aktif ama staffIdPattern/memberIdPattern tanımlı değil.');
      }
      for (const field of ['staffIdPattern', 'memberIdPattern']) {
        const pattern = reg.logParser[field];
        if (!pattern) continue;
        try {
          // Desen derlenebiliyor mu?
          new RegExp(pattern);
        } catch {
          err(`Kayıt logParser.${field} geçerli bir regex değil.`);
        }
      }
    }
    if (reg.audit?.enabled) {
      if (!reg.unregisteredRoleId || !reg.memberRoleId) {
        warn(
          'Audit yedek yöntemi aktif ama unregisteredRoleId/memberRoleId boş; yedek yöntem çalışmaz.',
        );
      } else if (!isSnowflake(reg.unregisteredRoleId) || !isSnowflake(reg.memberRoleId)) {
        err("Kayıt Audit yedek yöntemi rol ID'leri geçerli snowflake değil.");
      }
    }
    if (!reg.logParser?.enabled && !reg.audit?.enabled) {
      warn('Kayıt tespiti için ne logParser ne audit aktif; yalnızca harici köprü kullanılabilir.');
    }
  }

  // Başarımlar.
  const achievementKeys = new Set();
  for (const a of config.achievements || []) {
    if (!a.key || achievementKeys.has(a.key)) err(`Başarım anahtarı çift veya eksik: "${a.key}"`);
    achievementKeys.add(a.key);
    if (!a.metric || typeof a.threshold !== 'number' || a.threshold <= 0) {
      err(`Başarım "${a.key}" için geçerli metric/threshold gerekli.`);
    }
    if (a.roleId && !isSnowflake(a.roleId)) err(`Başarım "${a.key}" rol ID'si geçerli değil.`);
  }

  // Etkinlik presetleri.
  const presetKeys = new Set();
  for (const p of config.events?.presets || []) {
    if (!p.key || presetKeys.has(p.key))
      err(`Etkinlik preset anahtarı çift veya eksik: "${p.key}"`);
    presetKeys.add(p.key);
    if (typeof p.multiplier !== 'number' || p.multiplier < 1) {
      err(`Etkinlik "${p.key}" için geçerli çarpan gerekli.`);
    }
    if (p.durationHours !== undefined && (!isNumber(p.durationHours) || p.durationHours <= 0)) {
      err(`Etkinlik "${p.key}" için durationHours 0'dan büyük olmalı.`);
    }
  }

  if (Array.isArray(config.events?.appliesTo)) {
    for (const target of config.events.appliesTo) {
      if (!EVENT_TARGETS.has(target)) {
        err(`config.events.appliesTo geçersiz kategori: "${target}"`);
      }
    }
  }

  // Tekrarlayan etkinlik takvimi.
  const recurringKeys = new Set();
  (config.events?.recurring || []).forEach((entry, index) => {
    const label = `config.events.recurring[${index}]`;
    if (!entry?.key || recurringKeys.has(entry.key)) {
      err(`${label} için anahtar boş veya tekil değil: "${entry?.key}"`);
    }
    if (entry?.key) recurringKeys.add(entry.key);
    if (!isNumber(entry?.multiplier) || entry.multiplier < 1 || entry.multiplier > 10) {
      err(`${label}.multiplier 1-10 aralığında olmalı.`);
    }
    if (!inRange(entry?.day, 0, 6)) {
      err(`${label}.day 0-6 aralığında olmalı.`);
    }
    if (!inRange(entry?.hour, 0, 23)) {
      err(`${label}.hour 0-23 aralığında olmalı.`);
    }
    if (!isNumber(entry?.durationHours) || entry.durationHours <= 0) {
      err(`${label}.durationHours 0'dan büyük olmalı.`);
    }
  });

  // Haftalık denetim özeti.
  const digest = config.digest;
  if (digest) {
    if (!inRange(digest.day, 0, 6)) err('config.digest.day 0-6 aralığında olmalı.');
    if (!inRange(digest.hour, 0, 23)) err('config.digest.hour 0-23 aralığında olmalı.');
    if (!inRange(digest.minute, 0, 59)) err('config.digest.minute 0-59 aralığında olmalı.');
  }

  // Veri saklama süreleri.
  const retention = config.retention;
  if (retention) {
    if (!inRange(retention.hour, 0, 23)) err('config.retention.hour 0-23 aralığında olmalı.');
    if (!inRange(retention.minute, 0, 59)) {
      err('config.retention.minute 0-59 aralığında olmalı.');
    }
    for (const key of ['voiceSegmentsDays', 'processedRegistrationsDays', 'auditLogDays']) {
      if (!Number.isInteger(retention[key]) || retention[key] < 0) {
        err(`config.retention.${key} negatif olmayan bir tam sayı olmalı.`);
      }
    }
  }

  // İzin gün aralığı.
  const leave = config.leave || {};
  if (leave.enabled) {
    if (!Number.isInteger(leave.minDays) || leave.minDays < 1) {
      err('config.leave.minDays 1 veya daha büyük bir tam sayı olmalı.');
    }
    if (!Number.isInteger(leave.maxDays) || leave.maxDays < 1) {
      err('config.leave.maxDays 1 veya daha büyük bir tam sayı olmalı.');
    }
    if (
      Number.isInteger(leave.minDays) &&
      Number.isInteger(leave.maxDays) &&
      leave.minDays > leave.maxDays
    ) {
      err('config.leave.minDays, maxDays değerinden büyük olamaz.');
    }
    if (
      leave.yearlyQuotaDays !== undefined &&
      (!Number.isInteger(leave.yearlyQuotaDays) || leave.yearlyQuotaDays < 0)
    ) {
      err('config.leave.yearlyQuotaDays negatif olamaz.');
    }
  }

  // Görev şablonları ve seri ayarları.
  const quests = config.quests;
  if (quests?.enabled) {
    if (!isNumber(quests.dailyCompletionBonus) || quests.dailyCompletionBonus < 0) {
      err('config.quests.dailyCompletionBonus negatif olamaz.');
    }
    const streak = quests.streak || {};
    if (!Number.isInteger(streak.shieldEvery) || streak.shieldEvery < 1) {
      err('config.quests.streak.shieldEvery en az 1 olmalı.');
    }
    if (!Number.isInteger(streak.maxShields) || streak.maxShields < 0) {
      err('config.quests.streak.maxShields negatif olamaz.');
    }

    const templates = quests.templates || {};
    for (const period of ['daily', 'weekly']) {
      const list = Array.isArray(templates[period]) ? templates[period] : [];
      const countKey = period === 'daily' ? 'dailyCount' : 'weeklyCount';
      const count = quests[countKey];
      if (!Number.isInteger(count) || count < 0) {
        err(`config.quests.${countKey} negatif olmayan bir tam sayı olmalı.`);
      } else if (count > list.length) {
        err(
          `config.quests.${countKey} (${count}) ${period} şablon sayısından (${list.length}) fazla olamaz.`,
        );
      }

      const keys = new Set();
      list.forEach((tpl, index) => {
        const label = `config.quests.templates.${period}[${index}]`;
        if (!tpl?.key || keys.has(tpl.key)) {
          err(`${label} için anahtar boş veya tekil değil: "${tpl?.key}"`);
        }
        if (tpl?.key) keys.add(tpl.key);
        if (!QUEST_METRICS.has(tpl?.metric)) {
          err(`${label}.metric geçersiz: "${tpl?.metric}"`);
        }
        if (!isNumber(tpl?.target) || tpl.target <= 0) {
          err(`${label}.target 0'dan büyük olmalı.`);
        }
        if (!isNumber(tpl?.rewardPoints) || tpl.rewardPoints < 0) {
          err(`${label}.rewardPoints negatif olamaz.`);
        }
      });
    }
  }

  // Pasiflik radarı.
  const inactivity = config.inactivity;
  if (inactivity) {
    if (!['report', 'warn', 'demote'].includes(inactivity.mode)) {
      err(`config.inactivity.mode geçersiz: "${inactivity.mode}"`);
    }
    if (!isNumber(inactivity.warnAfterDays) || inactivity.warnAfterDays < 0) {
      err('config.inactivity.warnAfterDays negatif olamaz.');
    }
    if (!isNumber(inactivity.criticalAfterDays) || inactivity.criticalAfterDays < 0) {
      err('config.inactivity.criticalAfterDays negatif olamaz.');
    }
    if (
      isNumber(inactivity.warnAfterDays) &&
      isNumber(inactivity.criticalAfterDays) &&
      inactivity.warnAfterDays > inactivity.criticalAfterDays
    ) {
      err('config.inactivity.warnAfterDays, criticalAfterDays değerinden büyük olamaz.');
    }
    for (const key of ['weeklyMinimumPoints', 'staffTenureDays', 'demotionHoldDays']) {
      if (!isNumber(inactivity[key]) || inactivity[key] < 0) {
        err(`config.inactivity.${key} negatif olamaz.`);
      }
    }
    if (!inRange(inactivity.dailyHour, 0, 23)) {
      err('config.inactivity.dailyHour 0-23 aralığında olmalı.');
    }
    if (!inRange(inactivity.dailyMinute, 0, 59)) {
      err('config.inactivity.dailyMinute 0-59 aralığında olmalı.');
    }
    if (!inRange(inactivity.weeklyDay, 0, 6)) {
      err('config.inactivity.weeklyDay 0-6 aralığında olmalı.');
    }
    if (!inRange(inactivity.weeklyHour, 0, 23)) {
      err('config.inactivity.weeklyHour 0-23 aralığında olmalı.');
    }
    if (!inRange(inactivity.weeklyMinute, 0, 59)) {
      err('config.inactivity.weeklyMinute 0-59 aralığında olmalı.');
    }
  }

  // Puanlama katsayıları.
  const xp = config.xp;
  if (xp) {
    const voice = xp.voice || {};
    if (!isNumber(voice.pointsPerMinute) || voice.pointsPerMinute < 0) {
      err('config.xp.voice.pointsPerMinute negatif olamaz.');
    }
    if (!isNumber(voice.heartbeatSeconds) || voice.heartbeatSeconds < 1) {
      err('config.xp.voice.heartbeatSeconds en az 1 olmalı.');
    }
    if (!isNumber(voice.minSessionSeconds) || voice.minSessionSeconds < 0) {
      err('config.xp.voice.minSessionSeconds negatif olamaz.');
    }
    for (const [key, value] of Object.entries(voice.categoryMultipliers || {})) {
      if (!isNumber(value) || value < 0) {
        err(`config.xp.voice.categoryMultipliers["${key}"] negatif olamaz.`);
      }
    }

    const message = xp.message || {};
    if (!isNumber(message.points) || message.points < 0) {
      err('config.xp.message.points negatif olamaz.');
    }
    if (!isNumber(message.cooldownSeconds) || message.cooldownSeconds < 0) {
      err('config.xp.message.cooldownSeconds negatif olamaz.');
    }
    if (!isNumber(message.minLength) || message.minLength < 0) {
      err('config.xp.message.minLength negatif olamaz.');
    }

    const invite = xp.invite || {};
    if (!isNumber(invite.points) || invite.points < 0) {
      err('config.xp.invite.points negatif olamaz.');
    }
    if (!isNumber(invite.fakeAccountDays) || invite.fakeAccountDays < 0) {
      err('config.xp.invite.fakeAccountDays negatif olamaz.');
    }

    const register = xp.register || {};
    if (!isNumber(register.points) || register.points < 0) {
      err('config.xp.register.points negatif olamaz.');
    }
  }

  // Panel ve yedekleme sınırları.
  const panel = config.panel;
  if (panel) {
    if (!isNumber(panel.refreshIntervalMs) || panel.refreshIntervalMs < 1000) {
      err('config.panel.refreshIntervalMs en az 1000 olmalı.');
    }
    if (!inRange(panel.pageSize, 1, 25)) {
      err('config.panel.pageSize 1-25 aralığında olmalı.');
    }
  }

  const backup = config.backup;
  if (backup) {
    if (!Number.isInteger(backup.retentionCount) || backup.retentionCount < 1) {
      err('config.backup.retentionCount en az 1 olmalı.');
    }
  }

  // Haftanın yetkilisi zamanlaması.
  const weekly = config.weeklyStaff;
  if (weekly) {
    if (!inRange(weekly.day, 0, 6)) {
      err('config.weeklyStaff.day 0-6 aralığında olmalı.');
    }
    if (!inRange(weekly.hour, 0, 23)) {
      err('config.weeklyStaff.hour 0-23 aralığında olmalı.');
    }
    if (!inRange(weekly.minute, 0, 59)) {
      err('config.weeklyStaff.minute 0-59 aralığında olmalı.');
    }
    if (!isNumber(weekly.minPoints) || weekly.minPoints < 0) {
      err('config.weeklyStaff.minPoints negatif olamaz.');
    }
    if (!isNumber(weekly.minRegistrations) || weekly.minRegistrations < 0) {
      err('config.weeklyStaff.minRegistrations negatif olamaz.');
    }
  }

  // İzin rolü.
  if (
    config.leave?.enabled &&
    config.roles?.leaveRoleId &&
    !isSnowflake(config.roles.leaveRoleId)
  ) {
    err('config.roles.leaveRoleId geçerli bir rol ID değil.');
  }

  // İzin alanları (opsiyonel).
  for (const roleId of [
    ...(config.permissions?.adminRoleIds || []),
    ...(config.permissions?.managerRoleIds || []),
  ]) {
    if (!isSnowflake(roleId)) err(`Yetki rolü ID geçerli değil: ${roleId}`);
  }

  return issues;
}
