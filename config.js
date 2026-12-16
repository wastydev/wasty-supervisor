// =============================================================================
// Supervisor Bot Yapılandırması
// -----------------------------------------------------------------------------
// Bu dosya; sunucu içi rol/kanal ID'leri, puan katsayıları, rütbe eşikleri ve
// özellik bayraklarını barındırır. Hassas değerler (token vb.) .env dosyasında
// tutulur ve asla buraya yazılmaz.
//
// ID'leri Discord'da "Geliştirici Modu" açarak (Kullanıcı Ayarları -> Gelişmiş)
// ilgili role/kanala sağ tıklayıp "ID'yi Kopyala" ile alabilirsiniz.
// =============================================================================

// Kayıt log kanalı ID'si tek yerden yönetilir. .env üzerinden de verilebilir.
const REGISTER_LOG_CHANNEL_ID = process.env.REGISTER_LOG_CHANNEL_ID || '';

const config = {
  // ---------------------------------------------------------------------------
  // Sunucu
  // ---------------------------------------------------------------------------
  guild: {
    // Botun çalışacağı ana sunucu ID'si (Snowflake). .env içindeki GUILD_ID kullanılır.
    id: process.env.GUILD_ID || '',
  },

  // Günlük/haftalık periyot sınırlarının hesaplanacağı saat dilimi (IANA).
  timezone: 'Europe/Istanbul',

  // ---------------------------------------------------------------------------
  // Yetki Kontrolleri (Discord'da "Sunucu Sahibi" her zaman tam yetkilidir)
  // ---------------------------------------------------------------------------
  permissions: {
    // Tam yönetim komutlarını (/puan-ekle, /puan-sil, /stat-sifirla,
    // /rutbe-senkron) kullanabilecek roller.
    adminRoleIds: [],
    // Panel, izin onaylama vb. yönetici işlemlerini yapabilecek roller.
    managerRoleIds: [],
  },

  // ---------------------------------------------------------------------------
  // Kanallar (boş string bırakılırsa ilgili özellik/bildirim kapanır)
  // ---------------------------------------------------------------------------
  channels: {
    promotionLog: '', // Otomatik terfi/düşme bildirimleri
    pointLog: '', // Manuel puan ekleme/silme ve ceza kayıtları
    inactivityLog: '', // Pasiflik radarı raporları
    leaveLog: '', // İzin talepleri ve onay/ret durumları
    weeklyLog: '', // Haftanın yetkilisi duyuruları
    achievementLog: '', // Rozet/başarım duyuruları
    errorLog: '', // Kritik hata bildirimleri
    panel: '', // Canlı yetkili paneli mesajı
    digestLog: '', // Haftalık denetim özeti (boşsa weeklyLog kullanılır)
    // Kayıt botunun log attığı kanal ID'si (logParser için, varsayılan aktif).
    registerLog: REGISTER_LOG_CHANNEL_ID,
  },

  // ---------------------------------------------------------------------------
  // Rütbeler (hiyerarşik, minPoints'e göre artan sıralanır)
  // ---------------------------------------------------------------------------
  roles: {
    // key: benzersiz tanımlayıcı, label: görünen ad, id: Discord rol ID'si,
    // minPoints: bu kademeye ulaşmak için gereken toplam puan.
    ranks: [
      // { key: 'deneme', label: 'Deneme Yetkilisi', id: '', minPoints: 0 },
      // { key: 'yetkili', label: 'Yetkili', id: '', minPoints: 250 },
      // { key: 'usta', label: 'Usta Yetkili', id: '', minPoints: 1000 },
      // { key: 'yonetici', label: 'Baş Yetkili', id: '', minPoints: 3000 },
    ],
    // true: puan bir rütbe eşiğinin altına düşerse rütbe de otomatik düşer
    // (radar dışında varsayılan olarak yalnızca yükselme yapılır).
    demoteOnPointLoss: false,
    // İzinli üyelere verilecek rol.
    leaveRoleId: '',
    // Haftanın yetkilisine verilecek özel rol (boşsa rol verilmez).
    weeklyStaffRoleId: '',
    // true: otomatik terfi yerine onay kuyruğu (promotionLog kanalına butonlu istek).
    requirePromotionApproval: false,
  },

  // ---------------------------------------------------------------------------
  // Puanlama Katsayıları
  // ---------------------------------------------------------------------------
  xp: {
    voice: {
      pointsPerMinute: 1, // Dakika başına puan
      minSessionSeconds: 60, // Bu süreden kısa uygun segmentler puan kazanmaz
      requireCompany: true, // Kanalda (botlar hariç) tek başına olan puan kazanmaz
      ignoreSelfDeaf: true, // Kendini sağırlaştıran puan kazanmaz
      ignoreServerDeaf: true, // Sunucu tarafından sağırlaştırılan puan kazanmaz
      ignoreSelfMute: false, // Kendini susturan yine de puan kazanabilir
      excludedChannelIds: [], // Hiç puan kazandırmayacak ses kanalları
      excludedCategoryIds: [], // Hiç puan kazandırmayacak kategoriler
      // Kategori bazlı çarpanlar (kategori ID -> çarpan)
      categoryMultipliers: {},
      heartbeatSeconds: 60, // Ses tahakkuk periyodu
    },
    message: {
      points: 1, // Sayılan mesaj başına puan
      cooldownSeconds: 5, // Aynı kullanıcı için sayım aralığı
      minLength: 10, // Minimum mesaj uzunluğu (karakter)
      excludedChannelIds: [],
      excludedCategoryIds: [],
    },
    invite: {
      points: 25, // Geçerli davet başına puan
      fakeAccountDays: 7, // Bu günden yeni hesaplar "fake" sayılır
      revokeOnLeave: true, // Davet edilen kişi ayrılırsa puan geri alınır
      uniqueRewardOnce: true, // Aynı üye için yalnızca ilk geçerli davet ödüllendirilir
    },
    register: {
      points: 15, // Kayıt başına puan
      // Kayıt tespit yöntemi: 'logParser' (birincil) -> 'audit' (yedek)
      method: 'logParser',
      // Audit Log yedek yönteminin tetiklenmesi için rol geçiş tanımları.
      unregisteredRoleId: '', // "Kayıtsız" rolü (kaldırılan)
      memberRoleId: '', // Kayıt sonrası verilen "Üye" rolü
      audit: {
        enabled: true, // Audit Log yedek yöntemi (logParser yakalayamazsa)
        lookbackSeconds: 10, // Audit Log geriye bakma penceresi
        retries: 3, // Audit Log gecikmesi için deneme sayısı
        retryDelayMs: 1500,
      },
      logParser: {
        // KAYIT BOTU ENTEGRASYONU (VARSAYILAN AKTİF):
        // Ayrı bir kayıt botu kullanılıyorsa, kayıt işlemini yapan yetkili ile
        // kaydedilen üyenin ID'si kayıt log kanalındaki mesaj/embed'den çekilir.
        enabled: true,
        // Kayıt log kanal ID'si. Boşsa channels.registerLog kullanılır.
        channelId: REGISTER_LOG_CHANNEL_ID,
        // Kayıt eden yetkilinin ID'sini yakalayan Regex (ilk yakalanan grup ID'dir).
        // Örnek embed metinleri:
        //   "<@123456789012345678> tarafından kayıt edildi"  ->  staffIdPattern: '<@!?(\\d+)>'
        //   "Yetkili: <@!123456789012345678>"                ->  staffIdPattern: 'Yetkili:\\s*<@!?(\\d+)>'
        staffIdPattern: '<@!?(\\d+)>',
        // Kayıt edilen üyenin ID'sini yakalayan Regex (ilk yakalanan grup ID'dir).
        // Hem "Kayıt edilen: <@ID>" hem "<@STAFF> tarafından <@ID>" biçimini destekler.
        memberIdPattern: '(?:Kayıt edilen:|tarafından)\\s*<@!?(\\d+)>',
        // Kayıt botunun kullanabileceği örnek log şablonu:
        //   "✅ <@STAFF_ID> tarafından <@MEMBER_ID> kayıt edildi."
        // staffIdPattern/memberIdPattern bu şablona göre düzenlenebilir.
        exampleTemplate: '✅ <@STAFF_ID> tarafından <@MEMBER_ID> kayıt edildi.',
        // Yalnızca belirli kayıt botunun mesajlarını kabul etmek için botun
        // kullanıcı ID'sini yazın (boşsa tüm bot/kullanıcı mesajları denenir).
        allowedBotId: '',
        // Aynı yetkili+üye çifti için tekilleştirme penceresi (saniye).
        dedupeWindowSeconds: 120,
      },
    },
  },

  // ---------------------------------------------------------------------------
  // Günlük/Haftalık Görevler ve Seri Sistemi
  // ---------------------------------------------------------------------------
  quests: {
    enabled: true,
    dailyCount: 2, // Her gün atanacak görev sayısı
    weeklyCount: 2, // Her hafta atanacak görev sayısı
    dailyCompletionBonus: 10, // Tüm günlük görevler bitince ekstra puan (streak)
    streak: {
      shieldEvery: 7, // Her N günlük seride 1 kalkan kazanılır
      maxShields: 2, // Biriktirilebilecek maksimum kalkan
    },
    // metric değerleri: voiceMinutes | messages | validInvites | registrations | points
    templates: {
      daily: [
        {
          key: 'voice30',
          label: 'Seste 30 dakika kal',
          metric: 'voiceMinutes',
          target: 30,
          rewardPoints: 15,
        },
        { key: 'msg20', label: '20 mesaj yaz', metric: 'messages', target: 20, rewardPoints: 15 },
        {
          key: 'register2',
          label: '2 kayıt yap',
          metric: 'registrations',
          target: 2,
          rewardPoints: 25,
        },
        {
          key: 'invite1',
          label: '1 geçerli davet getir',
          metric: 'validInvites',
          target: 1,
          rewardPoints: 20,
        },
        {
          key: 'points100',
          label: '100 puan kazan',
          metric: 'points',
          target: 100,
          rewardPoints: 15,
        },
      ],
      weekly: [
        {
          key: 'voice180',
          label: 'Seste 3 saat kal',
          metric: 'voiceMinutes',
          target: 180,
          rewardPoints: 60,
        },
        {
          key: 'msg120',
          label: '120 mesaj yaz',
          metric: 'messages',
          target: 120,
          rewardPoints: 60,
        },
        {
          key: 'register8',
          label: '8 kayıt yap',
          metric: 'registrations',
          target: 8,
          rewardPoints: 100,
        },
        {
          key: 'invite5',
          label: '5 geçerli davet getir',
          metric: 'validInvites',
          target: 5,
          rewardPoints: 90,
        },
      ],
    },
  },

  // ---------------------------------------------------------------------------
  // Pasiflik Radarı
  // ---------------------------------------------------------------------------
  inactivity: {
    enabled: true,
    // mode: 'report' (sadece raporla) | 'warn' (DM + rapor) | 'demote' (uyar + rütbe düşür)
    mode: 'report',
    warnAfterDays: 3, // Bu gündür hiç aktivite yoksa "uyarı" aşaması
    criticalAfterDays: 7, // Bu gündür hiç aktivite yoksa "kritik" aşaması
    weeklyMinimumPoints: 150, // Haftalık minimum hedef
    staffTenureDays: 3, // Bu süreden yeni yetkililer radara takılmaz
    demotionHoldDays: 7, // Rütbe düşürülen yetkili bu süre terfi bekletmesinde kalır
    // Günlük ve haftalık kontrol zamanı (24 saat formatı)
    dailyHour: 9,
    dailyMinute: 0,
    weeklyDay: 1, // 0=Pazar ... 6=Cumartesi (1 = Pazartesi)
    weeklyHour: 9,
    weeklyMinute: 0,
  },

  // ---------------------------------------------------------------------------
  // İzin Modülü
  // ---------------------------------------------------------------------------
  leave: {
    enabled: true,
    minDays: 1,
    maxDays: 14,
    // Yıllık izin kotası (gün). 0 = sınırsız.
    yearlyQuotaDays: 0,
  },

  // ---------------------------------------------------------------------------
  // Başarımlar (Rozetler)
  // metric: voiceSeconds | messages | validInvites | registrations | points | bestStreak
  // ---------------------------------------------------------------------------
  achievements: [
    // { key: 'ses100', label: '100 Saat Ses', description: 'Toplam 100 saat seste kaldın!', metric: 'voiceSeconds', threshold: 360000, roleId: '', bonusPoints: 0 },
    // { key: 'kayit50', label: '50 Kayıt', description: '50 kayıt tamamladın!', metric: 'registrations', threshold: 50, roleId: '', bonusPoints: 0 },
  ],

  // ---------------------------------------------------------------------------
  // Haftanın Yetkilisi
  // ---------------------------------------------------------------------------
  weeklyStaff: {
    enabled: true,
    // Haftalık seçim: tamamlanan hafta Pazartesi 00:05'te değerlendirilir.
    day: 1, // 0=Pazar ... 6=Cumartesi
    hour: 0,
    minute: 5,
    minPoints: 100, // Kazanmak için haftalık minimum puan
    minRegistrations: 0, // Kazanmak için haftalık minimum kayıt
    // Eşitlik bozucu öncelik sırası: points, registrations, validInvites, voiceSeconds, messages
  },

  // ---------------------------------------------------------------------------
  // Etkinlik Çarpanı (Canlı panelden açılır/kapanır)
  // ---------------------------------------------------------------------------
  events: {
    // Paneldeki hazır etkinlik butonları (key benzersiz olmalı).
    presets: [
      { key: 'x15_2h', label: '1.5x (2 saat)', multiplier: 1.5, durationHours: 2 },
      { key: 'x2_24h', label: '2x (24 saat)', multiplier: 2, durationHours: 24 },
      { key: 'x2_weekend', label: '2x Hafta Sonu', multiplier: 2, durationHours: 48 },
    ],
    // Etkinlik çarpanının uygulanacağı kategoriler.
    appliesTo: ['voice', 'message', 'invite', 'register'],
    // Haftalık tekrarlayan etkinlikler: day 0=Pazar..6=Cumartesi, saat yerel saat diliminde.
    recurring: [
      // { key: 'hafta-sonu', label: '2x Hafta Sonu', multiplier: 2, day: 6, hour: 0, durationHours: 48 },
    ],
  },

  // ---------------------------------------------------------------------------
  // Canlı Yetkili Paneli
  // ---------------------------------------------------------------------------
  panel: {
    enabled: true,
    refreshIntervalMs: 60000, // Oto-yenileme aralığı (rate-limit dostu: yalnızca içerik değişirse edit atılır)
    pageSize: 10,
  },

  // ---------------------------------------------------------------------------
  // Veri Sıfırlama
  // ---------------------------------------------------------------------------
  reset: {
    // true: sıfırlanan yetkililerin yönetilen rütbe rolleri en alt kademeye çekilir.
    syncRoles: true,
  },

  // ---------------------------------------------------------------------------
  // Haftalık Denetim Özeti (digestLog / weeklyLog kanalına)
  // ---------------------------------------------------------------------------
  digest: {
    enabled: true,
    day: 1, // 0=Pazar ... 6=Cumartesi
    hour: 9,
    minute: 0,
  },

  // ---------------------------------------------------------------------------
  // Veri Saklama / Temizlik (günlük job)
  // ---------------------------------------------------------------------------
  retention: {
    enabled: true,
    hour: 4,
    minute: 0,
    voiceSegmentsDays: 180, // kapanmış ses segmentleri
    processedRegistrationsDays: 30, // işlenmiş harici kayıt staging satırları
    auditLogDays: 365, // denetim günlüğü (0 = temizleme kapalı)
  },

  // ---------------------------------------------------------------------------
  // Yedekleme (scripts/backup-db.js)
  // ---------------------------------------------------------------------------
  backup: {
    enabled: true,
    dir: './data/backups',
    retentionCount: 7, // Kaç yedek tutulacak
  },
};

export default config;
