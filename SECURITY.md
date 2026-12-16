# Güvenlik

## Desteklenen sürüm

En son etiketlenmiş sürüm güvenlik düzeltmelerini alır (`package.json` sürümü ve git tag).

## Hassas veri kuralları

- `DISCORD_TOKEN` yalnız `.env` dosyasında tutulur; repoya, loglara veya embed'lere yazılmaz.
- Vault/proje notlarına token, gerçek kullanıcı verisi veya prod IP eklenmez.
- Hata yanıtları kullanıcıya teknik detay (stack, `err.message`) sızdırmaz; ayrıntılar sunucu loglarında kalır.
- Yedek dosyaları `data/backups/` altında git dışında tutulur; `npm run backup:verify` ile doğrulanır.

## Açık bildirimi

Güvenlik açığı fark ederseniz public issue açmak yerine depo sahibine özel kanaldan bildirin.
