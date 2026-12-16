import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, runMigrations } from '../src/db/database.js';
import { backupDatabase } from '../src/utils/backup.js';
import { verifyBackup } from '../src/utils/backupVerify.js';

test('backupVerify: geçerli yedekte bütünlük ve tablo sayıları döner', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'supervisor-verify-'));
  try {
    const dbPath = join(dir, 'source.db');
    const db = openDatabase(dbPath);
    runMigrations(db);
    db.prepare(
      `INSERT INTO members (guild_id, user_id, points, rank_index, created_at, updated_at)
       VALUES ('g', 'u1', 10, -1, 1, 1)`,
    ).run();
    db.close();

    const { dest } = await backupDatabase({ dbPath, dir: join(dir, 'backups') });
    const result = verifyBackup(dest);
    assert.equal(result.ok, true);
    assert.equal(result.integrity, 'ok');
    assert.equal(result.tables.members, 1);
    assert.ok(result.tables.schema_migrations >= 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('backupVerify: bozuk dosyada hata fırlatır', () => {
  const dir = mkdtempSync(join(tmpdir(), 'supervisor-verify-bad-'));
  try {
    const file = join(dir, 'broken.db');
    writeFileSync(file, 'not a database');
    assert.throws(() => verifyBackup(file));
    assert.throws(() => verifyBackup(join(dir, 'missing.db')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
