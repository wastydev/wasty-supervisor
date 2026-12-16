// Yapılandırma doğrulaması: bot başlamadan önce açık ve erken hata verir.
// Hatalar (error) botu durdurur, uyarılar (warn) sadece loglanır.

const SNOWFLAKE_RE = /^\d{17,20}$/;

function isSnowflake(v) {
  return typeof v === 'string' && SNOWFLAKE_RE.test(v);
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
