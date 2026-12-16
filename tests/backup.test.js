import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';

import { backupDatabase } from '../src/utils/backup.js';

function makeDb(dir) {
  const dbPath = join(dir, 'supervisor.db');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)');
  db.prepare('INSERT INTO t (v) VALUES (?)').run('merhaba');
  db.close();
  return dbPath;
}

test('backupDatabase: satırları kopyalar ve tek dosya bırakır', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'supervisor-backup-'));
  try {
    const dbPath = makeDb(dir);
    const backupsDir = join(dir, 'backups');
    const { dest } = await backupDatabase({
      dbPath,
      dir: backupsDir,
      retention: 7,
      prefix: 'supervisor',
      now: 1000,
    });

    assert.equal(readdirSync(backupsDir).length, 1, 'WAL yan dosyası kalmamalı');

    const copy = new Database(dest, { readonly: true });
    const row = copy.prepare('SELECT v FROM t').get();
    const integrity = copy.pragma('integrity_check', { simple: true });
    copy.close();

    assert.equal(row.v, 'merhaba');
    assert.equal(integrity, 'ok');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('backupDatabase: retention kadar dosya tutar', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'supervisor-retention-'));
  try {
    const dbPath = makeDb(dir);
    const backupsDir = join(dir, 'backups');
    await backupDatabase({
      dbPath,
      dir: backupsDir,
      retention: 1,
      prefix: 'supervisor',
      now: 1000,
    });
    await backupDatabase({
      dbPath,
      dir: backupsDir,
      retention: 1,
      prefix: 'supervisor',
      now: 2000,
    });

    const files = readdirSync(backupsDir);
    assert.equal(files.length, 1);
    assert.match(files[0], /supervisor-/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
