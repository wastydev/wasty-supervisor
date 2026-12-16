# Supervisor UI ve Komut Stabilizasyonu — Tasarım

**Tarih:** 2026-12-16
**Durum:** Onaylandı (kullanıcı kapsamı onayladı: embed/UI birleştirme, komut stabilizasyonu, dokümantasyon + GitHub push)

## Amaç

Supervisor botunun kullanıcıya görünen tüm Discord çıktılarını tek bir görsel dile kavuşturmak ve komut/etkileşim akışlarını sınır durumlarında güvenilir hale getirmek.

## Hedefler

1. **Tek embed dili:** Tüm kullanıcı yanıtları `src/ui/embeds.js` üzerinden üretilir; ortak renk paleti, başlık ikonları, alan biçimi, marka footer'ı (`Supervisor`) ve zaman damgası kullanılır.
2. **Güvenli alanlar:** Kullanıcı girdisi içeren embed alanları Discord sınırlarına göre kısaltılır (alan değeri ≤ 1024, açıklama ≤ 4096, başlık ≤ 256); boş alan değeri `—` olur.
3. **Komut yanıt standardı:** Uzun sürebilecek veya Discord API'ye giden komutlar (`/puan-ekle`, `/puan-sil`, `/yetkili-panel`, `/rutbe-senkron`, `/izin talep`) önce ephemeral defer eder, sonra embed ile yanıtlar. Hata yolları da embed döndürür.
4. **Sınır durumu sağlamlığı:**
   - Bilinmeyen slash komutu ve bilinmeyen buton/menü `customId` yanıtsız bırakılmaz; ephemeral uyarı embed'i döner.
   - `handleInteractionError` deferred etkileşimde `editReply`, yanıtlanmış etkileşimde `followUp`, yeni etkileşimde `reply` kullanır.
   - `/izin` takvim tarihlerini doğrular (31.02 gibi geçersiz tarihler reddedilir); sebep alanları 300 karakterle sınırlanır.
   - `leave` onay/red butonları talep bazlı mutex ile serileştirilir; ikinci tıklama "zaten işlenmiş" yanıtı alır.
   - `reset` onayı tek kullanımlıktır; iptal ve onay yalnızca komutu çalıştıran kişi tarafından kullanılabilir; geçersiz `scope`/`target` reddedilir.
   - `panel` bilinmeyen işlem/preset için uyarı döndürür; `top` sayfa numarası aralık dışındaysa ilk sayfaya döner.
   - `/rutbe-senkron` bir kullanıcıdaki hatada tüm işlemi düşürmez; hata sayısını raporlar.
5. **Test ve yayın:** Tüm yeni davranışlar `node:test` ile Discord API'sine bağlanmadan test edilir; sürüm `1.1.0` olur, README güncellenir, commit + `v1.1.0` tag push edilir.

## Kapsam dışı

- Yeni slash komutu veya yeni iş özelliği eklemek.
- Veritabanı şeması/migration değişikliği.
- Canlı VPS deploy'u (vault kararı: şimdilik ertelendi).
- Panel ayarlarını DB'ye taşımak, Docker.

## Yaklaşım

- `src/ui/embeds.js`: `COLORS`, `BRAND`, `truncate`, `field`, `baseEmbed` (varyant/renk, başlık, açıklama, alanlar, yazar, thumbnail, marka footer'ı, zaman damgası) ve `successEmbed` / `errorEmbed` / `warningEmbed` / `infoEmbed` yardımcıları. Mevcut `baseEmbed` çağrıları geriye uyumlu kalır.
- `src/core/respond.js`: `deferEphemeral(interaction)` ve `respond(interaction, payload)` ile reply/defer/editReply/followUp geçişleri tek yerde.
- `views.js`, `panelRenderer.js`, komutlar ve etkileşim handler'ları bu yardımcıları kullanır.
- Hata yönetimi ve etkileşim yönlendirmesi bilinmeyen/geçersiz girdilerde sessiz kalmaz.

## Riskler ve geri dönüş

- Discord embed/footer biçim değişiklikleri mevcut testlerde içerik/metin beklentilerini etkileyebilir; testler yeni embed yapısına göre güncellenir.
- Panel footer'ı `Sayfa x/y` kalıbını korur (panel handler sayfa tespiti buna bağlı).
- Değişiklikler tek sürümde toplanır; sorun olursa `v1.0.0` etiketine dönülebilir.
