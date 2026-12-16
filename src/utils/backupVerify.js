import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';

const TABLES = ['members', 'xp_ledger', 'audit_log', 'schema_migrations'];

/**
 * Bir SQLite yedek dosyasını salt okunur açar, bütünlüğünü ve kritik tablo
 * sayılarını doğrular.
 * @param {string} dbPath
 * @returns {{ok: true, integrity: string, tables: Object<string, number|null>}}
 */
export function verifyBackup(dbPath) {
  if (!dbPath || !existsSync(dbPath)) {
    throw new Error(`Yedek bulunamadı: ${dbPath}`);
  }

  let db;
  try {
    db = new Database(dbPath, { readonly: true, fileMustExist: true });
    const integrity = db.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') {
      throw new Error(`Bütünlük doğrulaması başarısız: ${integrity}`);
    }
    const tables = {};
    for (const table of TABLES) {
      try {
        tables[table] = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;
      } catch {
        tables[table] = null;
      }
    }
    return { ok: true, integrity, tables };
  } finally {
    db?.close();
  }
}
