# Supervisor Bot

Modüler Discord **Yetkili Denetim ve Terfi Botu**. Sesli kanal, mesaj, davet ve kayıt aktivitelerini puanlar; rütbe terfilerini yönetir; günlük/haftalık görevler, seri, izin, başarım, pasiflik radarı, haftanın yetkilisi ve canlı yetkili paneli sunar.

> Node.js **22+** gerekir. Veri katmanı SQLite (`better-sqlite3`) üzerinde WAL modunda çalışır. PM2 için **tek instance / fork modu** zorunludur.
>
> **Sürüm:** `1.3.0` — denetim/terfi genişlemesi: `/puan-gecmis`, `/kariyer`, `/sezon`, `/takim-gorevi`, terfi onay kuyruğu, düzeltme talepleri, izin v2, bildirim tercihleri, tekrarlayan etkinlikler, retention, tablo dışa aktarma, `doctor`/`backup:verify`/`parser:test`, JSON log, `check`.

## İçindekiler

- [Kurulum](#kurulum)
- [Yapılandırma](#yapılandırma-configjs)
- [Komutlar](#komutlar)
- [Görsel Kimlik ve Etkileşim Standardı](#görsel-kimlik-ve-etkileşim-standardı)
- [Veritabanı ve Mimari](#veritabanı-ve-mimari)
- [Operasyon](#operasyon)

---

## Kurulum

```bash
npm install
cp .env.example .env
```

`.env` dosyasını doldurun:

```env
DISCORD_TOKEN=...
DISCORD_CLIENT_ID=...
GUILD_ID=...
DB_PATH=./data/supervisor.db
LOG_LEVEL=info
```

Ardından `config.js` içindeki rol, kanal ve rütbe ID'lerini doldurun. Slash komutlarını yükleyin:

```bash
npm run deploy
```

Botu başlatın:

```bash
npm start
# geliştirme için:
npm run dev
```

Testleri çalıştırmak için:

```bash
npm test
```

Test paketi Discord API'sine bağlanmadan `node:test` ile çalışır (42 test dosyası, 191 test). Kalite kapısı (tek komut: `npm run check`):

```bash
npm run lint
npm run format:check
```

GitHub Actions üzerinde Node.js 22 ile `npm ci` + lint + format:check + test otomatik çalıştırılır.

---

## Yapılandırma (`config.js`)

### Sunucu ve yetkiler

- `guild.id`: Botun çalıştığı sunucu ID'si.
- `timezone`: Günlük/haftalık sınırlar için saat dilimi (varsayılan `Europe/Istanbul`).
- `permissions.adminRoleIds`: `/puan-ekle`, `/puan-sil`, `/stat-sifirla`, `/rutbe-senkron` gibi tam yönetim komutları.
- `permissions.managerRoleIds`: Panel, izin onaylama gibi yönetici işlemleri.

Sunucu sahibi her zaman tam yetkilidir.

### Kanallar

`config.channels` altındaki alanlar boş bırakılırsa ilgili bildirim devre dışı kalır:

| Alan | Amaç |
| --- | --- |
| `promotionLog` | Terfi/duyuru mesajları |
| `pointLog` | Manuel puan ekleme/silme kayıtları |
| `inactivityLog` | Pasiflik radarı raporları |
| `leaveLog` | İzin talepleri ve onay/ret butonları |
| `weeklyLog` | Haftanın yetkilisi duyuruları |
| `achievementLog` | Başarım duyuruları |
| `errorLog` | Kritik hata bildirimleri |
| `panel` | Canlı yetkili paneli mesajının bulunduğu kanal |
| `registerLog` | Kayıt botunun log attığı kanal |

### Rütbeler

```js
roles: {
  ranks: [
    { key: 'deneme', label: 'Deneme Yetkilisi', id: 'ROL_ID', minPoints: 0 },
    { key: 'yetkili', label: 'Yetkili', id: 'ROL_ID', minPoints: 250 },
  ],
  demoteOnPointLoss: false,
  leaveRoleId: 'IZIN_ROL_ID',
  weeklyStaffRoleId: 'HAFTANIN_YETKILISI_ROL_ID',
}
```

- `minPoints` değerlerine göre eşik aşıldığında rütbe rolü otomatik verilir, eski rütbe rolleri alınır.
- Başarısız rol işlemleri `promotions` tablosunda `pending` olarak kalır ve periyodik olarak yeniden denenir.
- `demoteOnPointLoss: true` ise puan eşiğin altına düştüğünde rütbe otomatik düşer.

### Puanlama

- **Ses:** 60 saniyelik heartbeat segmentleriyle tahakkuk eder. AFK, hariç kanal/kategori, sağırlaştırılmış kullanıcı ve `requireCompany` kuralları uygulanır. Kategori çarpanları ve etkinlik çarpanı desteklenir.
- **Mesaj:** Minimum uzunluk, kanal/kategori hariç tutma ve kullanıcı başına cooldown.
- **Davet:** `fakeAccountDays` değerinden yeni hesaplar sahte sayılır; `revokeOnLeave` ile ayrılan üyenin puanı geri alınır; `uniqueRewardOnce` yeniden katılım çiftçiliğini engeller.
- **Kayıt:** Aşağıdaki kayıt botu entegrasyonu ile puanlanır.

Tüm puan değişiklikleri `xp_ledger` tablosuna **idempotent `ref_key`** ile yazılır. `members.points` bir önbellektir ve `xpService.rebuildTotals()` ile ledger'dan yeniden inşa edilebilir.

### Kayıt Botu Entegrasyonu (varsayılan: logParser)

Harici bir kayıt botu kullanılıyorsa **Kayıt Log Kanalı Ayrıştırıcısı** varsayılan olarak aktiftir:

```js
xp: {
  register: {
    points: 15,
    method: 'logParser',
    unregisteredRoleId: 'KAYITSIZ_ROL_ID',
    memberRoleId: 'UYE_ROL_ID',
    audit: { enabled: true, lookbackSeconds: 10, retries: 3, retryDelayMs: 1500 },
    logParser: {
      enabled: true,
      channelId: 'KAYIT_LOG_KANAL_ID', // veya channels.registerLog / REGISTER_LOG_CHANNEL_ID
      staffIdPattern: '<@!?(\\d+)>',
      memberIdPattern: '(?:Kayıt edilen:|tarafından)\\s*<@!?(\\d+)>',
      allowedBotId: '',
      dedupeWindowSeconds: 120,
    },
  },
}
```

- `REGISTER_LOG_CHANNEL_ID` ortam değişkeni ile kanal ID'si tek yerden verilebilir; `channels.registerLog` ve `logParser.channelId` bu değeri kullanır.
- `staffIdPattern` ve `memberIdPattern` içindeki **ilk yakalama grubu** Discord kullanıcı ID'sidir. Örnek mesaj/embed biçimleri:

  - `<@STAFF_ID> tarafından Kayıt edilen: <@MEMBER_ID> kayıt edildi.`
  - `✅ <@STAFF_ID> tarafından <@MEMBER_ID> kayıt edildi.`

  Varsayılan `memberIdPattern` her iki biçimi de yakalar. Kendi şablonunuz farklıysa regex'i buna göre güncelleyin; desenler tutmazsa ayrıştırıcı mesajdaki bahsedilen ilk iki farklı kullanıcı ID'sine geri döner.
- `allowedBotId` doldurulursa yalnızca o botun mesajları işlenir.
- **Audit Log yedeği:** Log ayrıştırıcı kaydı yakalayamazsa `guildMemberUpdate` üzerinden `unregisteredRoleId` kaldırılıp `memberRoleId` verilmesi Audit Log ile eşleştirilir. Aynı yetkili+üye çifti `dedupeWindowSeconds` içinde iki kez puanlanmaz.
- **Harici köprü:** Ayrı süreçteki botlar ortak SQLite tablosuna yazabilir:

  ```sql
  INSERT INTO external_registrations
    (guild_id, staff_id, member_id, external_id, created_at)
  VALUES ('SUNUCU_ID', 'YETKILI_ID', 'UYE_ID', 'benzersiz_id', 1700000000000);
  ```

  Supervisor bu satırları her dakika işler, puanı verir ve `processed = 1` yapar. Aynı süreçteki modüller `src/integrations/registrationBridge.js` içindeki `recordExternal` fonksiyonunu kullanabilir.

### Görevler ve Seri

`config.quests.templates.daily` / `weekly` altında görev tanımları bulunur. Metrikler: `voiceMinutes`, `messages`, `validInvites`, `registrations`, `points`. Görevler kullanıcı ve dönem anahtarına göre deterministik seçilir. Tüm günlük görevler tamamlanınca `dailyCompletionBonus` puan verilir ve seri ilerler; `streak.shieldEvery` günde bir kalkan kazanılır (`maxShields` sınırına kadar) ve kalkanlar kaçırılan günleri telafi eder.

### Pasiflik Radarı

`config.inactivity.mode`:

- `report` (varsayılan): Yalnızca `inactivityLog` kanalına raporlar.
- `warn`: Ayrıca yetkiliye DM gönderir.
- `demote`: Kritik aşamada bir kademe rütbe düşürür ve `demotionHoldDays` boyunca terfi bekletmesi uygular.

Günlük kontrol `dailyHour`/`dailyMinute`, haftalık minimum puan kontrolü `weeklyDay`/`weeklyHour`/`weeklyMinute` ile planlanır. İzinli yetkililer ve `staffTenureDays` değerinden yeni yetkililer radara takılmaz.

### İzin Modülü

`/izin talep`, `/izin durum`, `/izin iptal`, `/izin bekleyen`, `/izin rapor` komutlarıyla kullanılır. Yönetici raporu açık izinleri listeler. Onaylanan izinler başlangıçta `leaveRoleId` rolünü verir, bitişte otomatik kaldırır; bitişten 24 saat önce tercihe bağlı tek seferlik DM hatırlatıcısı gönderilir. `leave.minDays` ve `leave.maxDays` süre sınırlarını, `leave.yearlyQuotaDays` (0 = sınırsız) yıllık kotayı belirler.

### Başarımlar ve Haftanın Yetkilisi

- `config.achievements`: `{ key, label, description, metric, threshold, roleId, bonusPoints }`. Metrikler: `voiceSeconds`, `messages`, `validInvites`, `registrations`, `points`, `bestStreak`.
- `config.weeklyStaff`: Tamamlanan haftanın en iyi yetkilisini puan, kayıt, davet, ses ve mesaj sırasına göre seçer; `weeklyLog` kanalına duyurur ve `weeklyStaffRoleId` rolünü yönetir.

### Etkinlik Çarpanı ve Canlı Panel

- Canlı paneldeki etkinlik butonları `config.events.presets` üzerinden çalışır; çarpan `events.appliesTo` kategorilerine uygulanır.
- Panel `panel.refreshIntervalMs` (varsayılan 60 sn) aralığıyla yenilenir. Önceki render imzası (hash) veritabanında saklanır; **yalnızca içerik veya aktif etkinlik çarpanı değiştiyse** mesaj editlenir. Bu sayede Discord API rate-limit dostudur.

### Operasyonel genişleme ayarları (v1.3.0)

- `roles.requirePromotionApproval` (varsayılan `false`): `true` iken otomatik terfi yerine `promotions.status='pending_approval'` kaydı ve `promotionLog` kanalına butonlu onay isteği gider; yönetici onayı sonrası rol uygulanır, hata olursa `pending` retry kuyruğu devralır. `promotionLog` boşsa talep yine kaydedilir.
- `channels.digestLog`: haftalık denetim özeti ve takım hedefi/tekrarlayan etkinlik duyuruları (boşsa `weeklyLog`).
- `digest { enabled, day, hour, minute }`: geçen haftanın yükselenleri, terfi sayıları, görev tamamlama ve haftalık hedef altı personel özeti.
- `events.recurring[]`: `{ key, label, multiplier, day, hour, durationHours }` — haftalık tekrarlayan etkinlik; pencere içinde bir kez `xp_events` açar, aktif başka etkinliği ezmez.
- `retention { enabled, hour, minute, voiceSegmentsDays, processedRegistrationsDays, auditLogDays }`: günlük temizlik; `xp_ledger` asla silinmez, `0` ilgili temizliği kapatır.
- `LOG_FORMAT=json`: logger satırlarını `{ time, level, message }` JSON olarak yazar.

---

## Komutlar

| Komut | Açıklama | Yetki |
| --- | --- | --- |
| `/stat [kullanici]` | Yetkili istatistikleri, rütbe ilerlemesi ve kırılım | Herkes |
| `/top [kategori] [donem]` | Genel/ses/mesaj/davet/kayıt sıralaması | Herkes |
| `/puan-ekle kullanici miktar sebep` | Manuel bonus puan | Admin |
| `/puan-sil kullanici miktar sebep` | Manuel ceza puanı | Admin |
| `/puan-geri-al kullanici miktar sebep` | Manuel puanı gerekçeli geri alma (0'da sınırlanır) | Admin |
| `/puan-gecmis [kullanici] [kategori] [sayfa]` | Sayfalı puan defteri geçmişi (kendi geçmişi veya admin) | Yetkili / Admin |
| `/puan-itiraz islem sebep` | Bir puan hareketi için düzeltme talebi açar | Yetkili |
| `/kariyer [kullanici]` | Rütbe, kalan puan, bekletme ve terfi geçmişi | Herkes |
| `/denetim [tur] [kullanici] [sayfa] [csv]` | Filtreli/sayfalı denetim günlüğü; `csv:true` dosya indirir | Admin |
| `/ledger-dogrula [duzelt]` | Önbellek puanı ile ledger toplamını karşılaştırır/onarır | Admin |
| `/stat-sifirla kullanici\|sunucu` | Onaylı veri sıfırlama | Admin |
| `/gorev` | Günlük/haftalık görevler ve seri durumu | Herkes |
| `/takim-gorevi baslat\|durum` | Haftalık takım hedefi (puan/ses/mesaj/kayıt/davet) ve ilerlemesi | Durum: Herkes, başlat: Admin |
| `/izin talep\|durum\|iptal\|bekleyen\|rapor` | İzin yönetimi; `rapor` açık izinleri listeler | Yetkili / Yönetici |
| `/bildirim durum\|ayarla` | Pasiflik DM'i ve izin hatırlatıcı tercihleri | Herkes |
| `/basarim` | Başarım listesi | Herkes |
| `/sezon kapat\|goster\|liste` | Sezon sıralamasını arşivler/gösterir | Kapat: Admin |
| `/yetkili-panel` | Canlı paneli oluşturur/günceller | Yönetici |
| `/rutbe-senkron [kullanici] [deneme]` | Rütbe rollerini hizalar; `deneme:true` yalnızca raporlar | Admin |
| `/saglik` | Süreç, DB, scheduler, bekleyen terfi ve harici kuyruk raporu | Admin |
| `/kayit-durum` | Harici kuyruk, ret nedenleri, son kayıtlar | Admin |
| `/disa-aktar [donem]` | Yetkili istatistiklerini CSV olarak dışa aktarır | Admin |

---

## Görsel Kimlik ve Etkileşim Standardı

Tüm kullanıcı yanıtları ve bildirimler `src/ui/embeds.js` içindeki tek embed fabrikasından üretilir:

- **Marka footer'ı:** Her embed'in footer'ı `Supervisor` markasıyla biter (`Periyot: Günlük • Supervisor` gibi); panelde `Sayfa x/y` kalıbı korunur.
- **Varyantlar:** `primary`, `accent`, `success`, `warning`, `danger`, `info`, `neutral` renkleri ve `successEmbed` / `errorEmbed` / `warningEmbed` / `infoEmbed` yardımcıları ortak başlık ikonlarıyla kullanılır.
- **Güvenli alanlar:** Başlık ≤ 256, açıklama ≤ 4096, alan adı ≤ 256, alan değeri ≤ 1024, en fazla 25 alan; uzun değerler `…` ile kısaltılır, boş alan değeri `—` olur.
- **Kapsam:** `/stat`, `/top`, `/gorev`, `/basarim`, `/izin`, `/puan-ekle`, `/puan-sil`, `/puan-geri-al`, `/puan-gecmis`, `/puan-itiraz`, `/kariyer`, `/denetim`, `/ledger-dogrula`, `/takim-gorevi`, `/sezon`, `/bildirim`, `/saglik`, `/kayit-durum`, `/disa-aktar`, `/stat-sifirla`, `/yetkili-panel`, `/rutbe-senkron`, canlı panel, izin/terfi/düzeltme butonları, sıfırlama onay/sonuçları ve servis bildirimleri (terfi, başarım, pasiflik raporu, haftanın yetkilisi, haftalık özet, takım hedefi, tekrarlayan etkinlik) aynı dili kullanır.

### Etkileşim ve hata davranışı

- `src/core/respond.js` yanıt akışını tek yerde yönetir: yeni etkileşimde `reply`, deferred etkileşimde `editReply`, yanıtlanmış etkileşimde `followUp`. `ephemeral` varsayılan olarak açıktır.
- Discord API'sine gidebilecek komutlar (`/puan-ekle`, `/puan-sil`, `/puan-geri-al`, `/puan-itiraz`, `/denetim`, `/ledger-dogrula`, `/disa-aktar`, `/takim-gorevi baslat`, `/sezon kapat`, `/kayit-durum`, `/saglik`, `/yetkili-panel`, `/rutbe-senkron`, `/izin talep`) önce ephemeral `deferReply` eder; yavaş yanıt "Bu etkileşim başarısız oldu" hatasına düşmez.
- Terfi onayı (`promo:approve|reject`) ve düzeltme talebi (`corr:approve|reject`) butonları yalnızca yöneticilere (`isManager`) açıktır; kararlar `audit_log`'a yazılır ve mesaj butonları kaldırılarak güncellenir.
- `/puan-itiraz` yalnızca kişinin kendi pozitif puan hareketi için ve aynı hareket için tek bekleyen talep olacak şekilde çalışır; onay `manual_reversal` kategorili idempotent ledger kaydı üretir.
- `/puan-geri-al` ledger'a `manual_reversal` kategorili negatif ve idempotent kayıt yazar (`refKey` etkileşim bazlıdır); aynı etkileşim tekrar işlenirse puan düşmez. Puan 0'ın altına inmez ve gerçekleşen tutar raporlanır.
- `/denetim` `audit_log` kayıtlarını tür ve kullanıcı (işlemi yapan veya hedef) filtreleriyle en yeni önce listeler; sayfa aralık dışıysa son sayfaya klamp edilir.
- Açılışta `validateConfig` yalnızca zorunlu ID'leri değil; `leave` gün sırası, `inactivity` eşik sırası/modu, `quests` şablon sayısı/metrik/anahtarları, `xp` katsayıları, `events.appliesTo`, `panel`, `backup` ve `weeklyStaff` zaman alanlarını da doğrular.
- `AppError` türevi hatalar kullanıcıya uyarı embed'i, beklenmeyen hatalar teknik detay içermeyen hata embed'i olarak döner; hata kanalına da embed gider.
- Bilinmeyen slash komutu veya tanınmayan buton `customId`'si sessiz kalmaz; ephemeral uyarı embed'i döner.
- `/izin` takvim tarihlerini doğrular (örn. `31.02.2026` reddedilir); tüm sebep alanları 300 karakterle sınırlıdır.
- İzin onay/red butonları talep bazlı kilit (`KeyedMutex`) kullanır; eşzamanlı iki tıklamada yalnızca biri işlem uygular.
- `/stat-sifirla` onayı tek kullanımlıktır; onay ve iptal yalnızca komutu çalıştıran kullanıcıya açıktır.
- Panel bilinmeyen işlem/presette uyarı döner; `/top` aralık dışı sayfada ilk sayfaya döner; `/rutbe-senkron` tek kullanıcı hatasında diğerlerini sürdürür ve atlanan sayısını raporlar.

---

## Veritabanı ve Mimari

- `src/core/`: yapılandırma doğrulama, zaman dilimi yardımcıları, logger, hata yönetimi, etkileşim yanıt yardımcısı (`respond.js`), Discord adapter, zamanlayıcı, mutex.
- `src/db/`: SQLite bağlantısı ve `migrations/001_init.sql` şeması.
- `src/services/`: puan defteri, istatistik, rütbe, ses, mesaj, davet, kayıt, görev, izin, başarım, haftanın yetkilisi, pasiflik, panel, sıfırlama, denetim ve aktivite servisleri.
- `src/ui/`: embed, bileşen, ilerleme çubuğu, panel render ve görünümler.
- `src/interactions/`, `src/commands/`, `src/events/`, `src/schedules/`, `src/loaders/`, `src/integrations/`: Discord katmanı ve zamanlanmış işler.

Önemli tablolar: `members`, `xp_ledger`, `voice_segments`, `invite_joins`, `registrations`, `promotions`, `quest_completions`, `streaks`, `leave_requests`, `achievements_unlocked`, `weekly_winners`, `xp_events`, `radar_actions`, `scheduler_runs`, `guild_settings`, `audit_log`, `external_registrations` ve v1.3.0 ile eklenen `seasons`, `leaderboard_archive`, `member_preferences`, `team_goals`, `correction_requests` (migration `002_ops_extension.sql`; `leave_requests.reminder_sent_at` kolonu).

### Migration disiplini

- `src/db/migrations/` altındaki dosyalar `NNN_isim.sql` biçiminde sıralanır; runner bekleyen tüm dosyaları tek transaction'da uygular ve `schema_migrations` tablosuna yazar.
- Uygulanmış bir dosya **asla düzenlenmez**; şema değişikliği her zaman yeni numaralı dosyadır.
- İleri sürüm kuralı: yeni migration SQLite'ın transaction'lı DDL'ine uygun olmalı ve eklenen kolonlar `NULL`/varsayılanlı olmalıdır. Yıkıcı değişiklik (kolon/tablo silme, tip değişimi) öncesi `npm run backup` alınır; migration geri alma yerine yeni ileri migration yazılır.
- Migration uygulanmadan önce bot süreci durdurulur; açılışta hata olursa süreç başlamaz.

---

## Operasyon

### Komut deploy (slash komut kaydı)

```bash
npm run deploy
# eşdeğer ad: npm run deploy:commands
```

`DISCORD_TOKEN`, `DISCORD_CLIENT_ID` ve `GUILD_ID` (veya `config.guild.id`) gereklidir. Bu komut **yalnızca slash komutlarını Discord'a kaydeder**; uygulama kodunu dağıtmaz.

### Uygulama deploy ve geri alma

Canlı hedef henüz kayıtlı değil (`/opt/supervisor` yalnızca öneridir). Canlıya çıkarken izlenecek yol:

1. **Yedek:** `npm run backup` — yedeğin `integrity_check` doğrulamasından geçtiği loglanır.
2. **Kalite kapısı:** `npm ci && npm run lint && npm run format:check && npm test`.
3. **Dosyaları kopyala:** kod + `package.json` + `package-lock.json` + `ecosystem.config.cjs` (`node_modules` hariç); `.env` ve `data/`'ya dokunma.
4. **Bağımlılık:** hedef dizinde `npm ci --omit=dev`.
5. **Yeniden başlat:** `pm2 restart supervisor-bot --update-env`, ardından `pm2 logs supervisor-bot --lines 50` ile açılış doğrulaması.
6. **İstenirse komut kaydı:** yalnız slash komutları değiştiyse `npm run deploy:commands`.

**Geri alma:** bir önceki sürümün kopyasını geri yaz → `npm ci --omit=dev` → `pm2 restart supervisor-bot`. Şema değişikliği yapıldıysa migration geri alınmaz; yedekten dönmek için botu durdur, `data/supervisor.db`'yi yedekle değiştir, `-wal`/`-shm` yan dosyalarını sil ve başlat. Sürüm etiketi/commit ayrı olmadığı için kopya öncesi dizinin tarihli kopyası (`supervisor-backup-<tarih>/`) alınır.

### Teşhis, doğrulama ve önizleme scriptleri

| Script | Açıklama |
|---|---|
| `npm run doctor` | Env, `validateConfig` kuralları, SQLite bütünlüğü ve migration sayısı |
| `npm run backup:verify` | En son (veya verilen) yedeği salt okunur açıp bütünlük + tablo sayılarını doğrular |
| `npm run parser:test -- "<örnek metin>"` | Kayıt `logParser` regex'lerini örnek metinle sınar |
| `npm run preview:embeds` | `docs/embed-preview.html` — 22 embed örneğini Discord görünümünde üretir |
| `npm run check` | `lint + format:check + test` |

### Veritabanı yedekleme

```bash
npm run backup
npm run backup:verify
```

Yedekler `config.backup.dir` (varsayılan `./data/backups`) altına zaman damgalı olarak yazılır; `retentionCount` kadar yedek tutulur. `config.backup.enabled = false` ise script atlanır. Yedek kopyası tek dosyadır (WAL yan dosyası bırakmaz) ve yazıldıktan sonra `PRAGMA integrity_check` ile doğrulanır; doğrulama başarısızsa dosya silinir ve script hata ile çıkar. Zamanlanmış yedek için sunucu cron/Task Scheduler üzerinden `npm run backup` çalıştırılabilir.

### PM2

```bash
pm2 start ecosystem.config.cjs
pm2 logs supervisor-bot
pm2 save
```

`ecosystem.config.cjs` tek instance ve `fork` modu kullanır. SQLite ve Discord event handler'ları nedeniyle **cluster modu kullanılmamalıdır**.

### Sağlık ve hata yönetimi

- Beklenmeyen interaction hataları kullanıcıya teknik detay sızdırmadan yanıtlanır; `channels.errorLog` kanalına yalnız hata adı/kodu ve "ayrıntılar sunucu loglarında" notu gider (ham hata mesajı/stack kanala yazılmaz).
- `SIGINT`/`SIGTERM` sinyallerinde açık ses segmentleri kapatılır, zamanlayıcılar durdurulur, Discord client ve veritabanı düzgünce kapatılır.
- Çökme sonrası açık kalan ses segmentleri başlangıçta kapatılır; kaçırılan günlük/haftalık görevler `scheduler_runs` tablosu sayesinde bir kez telafi edilir.
