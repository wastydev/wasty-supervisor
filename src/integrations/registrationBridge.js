// Harici kayıt entegrasyon köprüsü.
//
// Ayrı bir kayıt botu/kayıt sistemi iki yoldan entegre olabilir:
//
// 1) Modüler metod (aynı süreçteki başka bir modül için):
//      import { recordExternal } from './integrations/registrationBridge.js';
//      await recordExternal(ctx, { staffId, memberId, externalId });
//
// 2) Ortak SQLite tablosu (ayrı süreçteki botlar için):
//      Supervisor botu `external_registrations` tablosunu her dakika tarar.
//      Harici bot aynı DB dosyasına (WAL çoklu süreç destekler) şu satırı yazar:
//
//      INSERT INTO external_registrations
//        (guild_id, staff_id, member_id, external_id, created_at)
//      VALUES ('<guild>', '<staffId>', '<memberId>', '<uniqueId>', <unixMs>);
//
// Supervisor işler, puanı verir ve processed=1 yapar.

export async function recordExternal(ctx, { staffId, memberId, externalId }) {
  return ctx.services.registration.recordExternal({ staffId, memberId, externalId });
}

export async function pollExternal(ctx) {
  const db = ctx.db;
  const guildId = ctx.config.guild.id;
  const rows = db
    .prepare(
      'SELECT * FROM external_registrations WHERE guild_id = ? AND processed = 0 ORDER BY id ASC',
    )
    .all(guildId);

  let processed = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      const result = ctx.services.registration.recordExternal({
        staffId: row.staff_id,
        memberId: row.member_id,
        externalId: row.external_id,
      });
      db.prepare('UPDATE external_registrations SET processed = 1 WHERE id = ?').run(row.id);
      if (result.recorded) {
        processed += 1;
      } else {
        // Geçersiz/tekrar/yetkisiz satır sessizce yutulmaz: kalıcı iz bırak.
        ctx.services.audit?.log?.({
          guildId,
          type: 'external_registration_rejected',
          actorId: null,
          targetId: row.staff_id,
          details: {
            reason: result.reason || 'unknown',
            externalId: row.external_id,
            memberId: row.member_id,
          },
        });
        ctx.logger?.warn?.(
          `Harici kayıt reddedildi (id=${row.id}, reason=${result.reason || 'unknown'}).`,
        );
      }
    } catch (err) {
      failed += 1;
      ctx.logger?.error?.(`Harici kayıt işlenemedi (id=${row.id}):`, err);
      // Geçici hata olabilir; satırı processed bırakma, sonraki turda yeniden denenir.
    }
  }
  if (failed) ctx.logger?.warn?.(`Harici kayıtlardan ${failed} tanesi işlenemedi.`);
  return processed;
}
