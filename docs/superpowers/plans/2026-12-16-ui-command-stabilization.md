# Supervisor UI ve Komut Stabilizasyonu — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Supervisor botunun tüm kullanıcı çıktılarını ortak embed diline taşımak ve komut/etkileşim sınır durumlarını güvenilir hale getirmek.

**Architecture:** `src/ui/embeds.js` tek embed fabrikası; `src/core/respond.js` tek etkileşim yanıt yardımcısı. Görünümler (`views.js`, `panelRenderer.js`), komutlar ve handler'lar bu iki modülü kullanır. Sınır durumları handler/komut seviyesinde doğrulanır ve `node:test` ile kapsanır.

**Tech Stack:** Node.js 22 ESM, discord.js v14, better-sqlite3, node:test, ESLint 10, Prettier 3.

**Spec:** `docs/superpowers/specs/2026-12-16-ui-command-stabilization-design.md`

## Global Constraints

- Node.js `>=22`, ESM (`"type": "module"`), yerel importlarda `.js` uzantısı zorunlu.
- Yeni npm bağımlılığı eklenmez.
- Discord API'sine bağlanmadan `node:test`; testlerde geçici/bellek içi SQLite ve sahte Discord kullanılır.
- Panel footer'ı `Sayfa x/y` kalıbını korur.
- Tüm kullanıcı metinleri Türkçe; mevcut mesaj anahtarları/ifadeleri testlerde aranıyorsa korunur.
- Her görev sonunda `npm run lint`, `npm run format:check`, `npm test` temiz olmalıdır.

## Review Focus

- Kullanıcı girdisi embed alanı sınırını aşarsa (1024 karakter) Discord API hatası oluşmamalı; `field()` kısaltmalı.
- Deferred etkileşimde hata oluşursa `editReply` kullanılmalı; ikinci bir `reply` denenmemeli.
- Bilinmeyen buton `customId`'si veya bilinmeyen komut yanıtsız kalmamalı.
- Aynı izin talebine eşzamanlı iki onay/red tıklamasında yalnızca biri işlem uygulamalı.
- Aynı sıfırlama onayı iki kez tıklanırsa ikinci istek sıfırlamayı tekrar çalıştırmamalı.

---

### Task 1: Embed fabrikası ve marka footer'ı

**Files:**
- Modify: `src/ui/embeds.js`
- Test: `tests/ui.test.js`

**Interfaces:**
- Produces: `COLORS`, `BRAND`, `truncate(value, max)`, `field(name, value, inline)`, `baseEmbed(options)`, `successEmbed(input, options)`, `errorEmbed(input, options)`, `warningEmbed(input, options)`, `infoEmbed(input, options)`.

- [x] Test: marka footer'ı, varyant renkleri/başlıkları, `truncate`/`field` sınırları (1024) doğrulanır.
- [x] `src/ui/embeds.js` yeni fabrika ve yardımcılarla güncellenir.
- [x] `node --test tests/ui.test.js` geçer.

### Task 2: Görünümler ve panelin yeni embed diline taşınması

**Files:**
- Modify: `src/ui/views.js`, `src/ui/panelRenderer.js`
- Test: `tests/ui.test.js`, `tests/panel.test.js`

**Interfaces:**
- Consumes: Task 1 embed fabrikası.
- Produces: `renderStat`, `renderTop` (sayfa aralığı düzeltmesi), `renderGorev`, panel `render` çıktıları marka footer'lı ve güvenli alanlı.

- [x] Test: `renderStat`/`renderTop`/`renderGorev`/panel çıktılarında marka footer'ı, beklenen alan/başlıklar; `renderTop` aralık dışı sayfada 0. sayfaya döner.
- [x] `views.js` ve `panelRenderer.js` `baseEmbed`/`field` kullanacak şekilde güncellenir; panel footer'ı `Sayfa x/y` kalıbını korur.
- [x] Testler geçer.

### Task 3: Etkileşim yanıt yardımcısı ve hata yönetimi

**Files:**
- Create: `src/core/respond.js`
- Modify: `src/core/errorHandler.js`, `src/events/interactionCreate.js`, `src/interactions/index.js`
- Test: `tests/stabilization.test.js`, `tests/errorHandler.test.js`

**Interfaces:**
- Produces: `deferEphemeral(interaction): Promise<boolean>`, `respond(interaction, payload): Promise<unknown>`.
- `handleInteractionError`: AppError → uyarı embed'i, bilinmeyen hata → hata embed'i; deferred ise `editReply`, replied ise `followUp`, değilse `reply`.
- Bilinmeyen komut ve bilinmeyen component `customId` ephemeral uyarı embed'i ile yanıtlanır.

- [x] Testler: bilinmeyen komut, bilinmeyen buton, deferred hata `editReply`, replied hata `followUp`, bilinmeyen hata mesajının teknik detay sızdırmaması.
- [x] `respond.js` eklenir; `errorHandler.js`, `interactionCreate.js`, `interactions/index.js` güncellenir.
- [x] Testler geçer.

### Task 4: Komutların embed ve defer standardına taşınması

**Files:**
- Modify: `src/commands/puan-ekle.js`, `src/commands/puan-sil.js`, `src/commands/izin.js`, `src/commands/stat-sifirla.js`, `src/commands/gorev.js`, `src/commands/yetkili-panel.js`, `src/commands/basarim.js`, `src/commands/rutbe-senkron.js`
- Test: `tests/commands.test.js`, `tests/stabilization.test.js`

**Interfaces:**
- Consumes: Task 1 embed fabrikası, Task 3 `respond`/`deferEphemeral`.
- `/puan-ekle`, `/puan-sil`, `/yetkili-panel`, `/rutbe-senkron`, `/izin talep` defer + embed editReply kullanır.
- `/izin` geçersiz takvim tarihini reddeder; `sebep` seçenekleri 300 karakterle sınırlıdır.
- `/rutbe-senkron` kullanıcı bazlı hatayı izole eder ve raporlar.
- `/stat-sifirla` iptal butonuna kullanıcı ID'si ekler.

- [x] Testler güncellenir/eklenir; ardından komutlar güncellenir.
- [x] Testler geçer.

### Task 5: Etkileşim handler'larının sağlamlaştırılması

**Files:**
- Modify: `src/interactions/handlers/leave.js`, `src/interactions/handlers/panel.js`, `src/interactions/handlers/reset.js`, `src/interactions/handlers/top.js`, `src/interactions/handlers/stat.js`
- Test: `tests/stabilization.test.js`

**Interfaces:**
- `leave`: geçersiz action/id uyarısı; talep bazlı `KeyedMutex` ile çift işlem engeli; embed'li onay/red.
- `panel`: bilinmeyen işlem/preset uyarısı.
- `reset`: iptal/onayda kullanıcı eşleşmesi, `scope`/`target` doğrulaması, nonce tek kullanımı, embed'li sonuç.
- `top`: aralık dışı sayfa ilk sayfaya döner; `stat`: hedef ID yoksa etkileşim kullanıcısını kullanır.

- [x] Testler eklenir; handler'lar güncellenir; testler geçer.

### Task 6: Dokümantasyon, sürüm ve GitHub yayını

**Files:**
- Modify: `package.json` (`version: 1.1.0`), `README.md`
- Vault: `Projects/Public/supervisor.md` (+ gerekirse `Projects/wasty.md`)

**Interfaces:**
- README; embed/etkileşim standardı, defer davranışı, hata/sınır durumları ve güncel test sayısı ile güncellenir.

- [x] `package.json` sürümü `1.1.0`; README güncellenir.
- [x] `npm test`, `npm run lint`, `npm run format:check` tam temiz.
- [x] Vault proje notu güncellenir.
- [x] Commit'ler oluşturulur, `v1.1.0` tag eklenir, `origin/main` ve tag push edilir.
