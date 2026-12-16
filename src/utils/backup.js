// WAL-güvenli SQLite yedeği: online backup API + bütünlük doğrulaması + saklama.
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Tutarlı bir SQLite yedeği oluşturur.
 * Kopya tek dosyadır (WAL yan dosyası bırakmaz) ve `PRAGMA integrity_check`
 * ile doğrulanır; doğrulanamayan yedek silinir ve hata fırlatılır.
 *
 * @param {object} options
 * @param {string} options.dbPath - Kaynak veritabanı
 * @param {string} options.dir - Yedek klasörü
 * @param {number} [options.retention=7] - Tutulacak en yeni yedek sayısı
 * @param {string} [options.prefix='supervisor'] - Dosya adı öneki
 * @param {number} [options.now=Date.now()] - Dosya adında kullanılacak zaman
 * @returns {Promise<{dest: string, removed: string[]}>}
 */
export async function backupDatabase({
  dbPath,
  dir,
  retention = 7,
  prefix = 'supervisor',
  now = Date.now(),
}) {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Veritabanı bulunamadı: ${dbPath}`);
  }

  fs.mkdirSync(dir, { recursive: true });

  const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
  const dest = path.join(dir, `${prefix}-${stamp}.db`);

  const src = new Database(dbPath, { readonly: true });
  try {
    // better-sqlite3 backup API asenkrondur; tamamlanması beklenmelidir.
    await src.backup(dest);
  } catch (err) {
    removeIfExists(dest);
    throw err;
  } finally {
    src.close();
  }

  // Kopya WAL modunu devralır; tek dosya kalsın diye DELETE'e çevir ve doğrula.
  const copy = new Database(dest);
  try {
    copy.pragma('journal_mode = DELETE');
    const integrity = copy.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') {
      throw new Error(`Yedek bütünlük doğrulaması başarısız: ${integrity}`);
    }
  } catch (err) {
    copy.close();
    removeIfExists(dest);
    throw err;
  }
  copy.close();

  const removed = pruneOldBackups(dir, prefix, retention);
  return { dest, removed };
}

function removeIfExists(file) {
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    /* yarım dosya temizlenemedi */
  }
}

function pruneOldBackups(dir, prefix, retention) {
  const removed = [];
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(`${prefix}-`) && f.endsWith('.db'))
    .sort();

  while (files.length > retention) {
    const oldest = files.shift();
    fs.unlinkSync(path.join(dir, oldest));
    removed.push(oldest);
  }
  return removed;
}
