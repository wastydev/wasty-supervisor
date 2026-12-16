import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { baseConfig, mergeConfig } from './helpers.js';
import { openDatabase, runMigrations } from '../src/db/database.js';
import { runDoctor, formatDoctorReport } from '../src/core/doctor.js';

const GOOD_ENV = { DISCORD_TOKEN: 'real-token', DISCORD_CLIENT_ID: '123456789012345678' };

test('doctor: geçerli env + geçerli config + DB yok → uyarı ile geçer', () => {
  const dir = mkdtempSync(join(tmpdir(), 'supervisor-doctor-'));
  try {
    const result = runDoctor({
      env: GOOD_ENV,
      config: baseConfig(),
      dbPath: join(dir, 'missing.db'),
    });
    assert.equal(result.exitCode, 0);
    assert.equal(
      result.checks.some((c) => c.status === 'error'),
      false,
    );
    assert.equal(result.checks.find((c) => c.name === 'Database').status, 'warn');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('doctor: eksik token, placeholder ve bozuk config hata verir', () => {
  const missing = runDoctor({ env: {}, config: baseConfig(), dbPath: undefined });
  assert.equal(missing.exitCode, 1);
  assert.equal(missing.checks.find((c) => c.name === 'DISCORD_TOKEN').status, 'error');

  const placeholder = runDoctor({
    env: { DISCORD_TOKEN: 'your_bot_token_here' },
    config: mergeConfig(baseConfig(), { guild: { id: 'bozuk' } }),
    dbPath: undefined,
  });
  assert.equal(placeholder.exitCode, 1);
  assert.match(placeholder.checks.find((c) => c.name === 'DISCORD_TOKEN').detail, /placeholder/);
  const configCheck = placeholder.checks.find((c) => c.name === 'Config');
  assert.equal(configCheck.status, 'error');
  assert.match(configCheck.detail, /guild\.id/);
});

test('doctor: migrate edilmiş DB bütünlük ve migration sayısı döner', () => {
  const dir = mkdtempSync(join(tmpdir(), 'supervisor-doctor-db-'));
  const dbPath = join(dir, 'supervisor.db');
  try {
    const db = openDatabase(dbPath);
    runMigrations(db);
    db.close();

    const result = runDoctor({ env: GOOD_ENV, config: baseConfig(), dbPath });
    assert.equal(result.exitCode, 0);
    assert.equal(result.checks.find((c) => c.name === 'Database integrity').status, 'ok');
    assert.match(result.checks.find((c) => c.name === 'Migrations').detail, /2\//);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('doctor: formatDoctorReport durum satırları ve özet üretir', () => {
  const report = formatDoctorReport({
    checks: [
      { status: 'ok', name: 'DISCORD_TOKEN', detail: 'set' },
      { status: 'warn', name: 'Database', detail: 'missing' },
      { status: 'error', name: 'Config', detail: 'broken' },
    ],
    exitCode: 1,
  });
  assert.match(report, /\[OK\] DISCORD_TOKEN: set/);
  assert.match(report, /\[WARN\] Database: missing/);
  assert.match(report, /\[ERROR\] Config: broken/);
  assert.match(report, /1 error\(s\), 1 warning\(s\)/);
});
