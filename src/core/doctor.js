import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { validateConfig } from './validate.js';

const MIGRATIONS_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'db',
  'migrations',
);
const TOKEN_PLACEHOLDER = 'your_bot_token_here';
const SNOWFLAKE_PATTERN = /^\d{17,20}$/;

function check(status, name, detail) {
  return { status, name, detail };
}

/**
 * Ortam, yapılandırma ve SQLite sağlığını yan etkisiz denetler.
 * @param {object} [options]
 * @param {Record<string,string|undefined>} [options.env]
 * @param {object|null} [options.config]
 * @param {string} [options.dbPath]
 */
export function runDoctor({ env = process.env, config = null, dbPath } = {}) {
  const checks = [];

  const token = String(env.DISCORD_TOKEN ?? '').trim();
  if (!token) {
    checks.push(check('error', 'DISCORD_TOKEN', 'missing'));
  } else if (token.includes(TOKEN_PLACEHOLDER)) {
    checks.push(check('error', 'DISCORD_TOKEN', 'still contains the .env.example placeholder'));
  } else {
    checks.push(check('ok', 'DISCORD_TOKEN', 'set'));
  }

  const clientId = String(env.DISCORD_CLIENT_ID ?? '').trim();
  if (!clientId) {
    checks.push(check('warn', 'DISCORD_CLIENT_ID', 'not set (needed for command deploy)'));
  } else if (!SNOWFLAKE_PATTERN.test(clientId)) {
    checks.push(check('warn', 'DISCORD_CLIENT_ID', 'expected a 17-20 digit snowflake'));
  } else {
    checks.push(check('ok', 'DISCORD_CLIENT_ID', clientId));
  }

  if (config) {
    const issues = validateConfig(config);
    const errors = issues.filter((issue) => issue.level === 'error');
    const warnings = issues.filter((issue) => issue.level === 'warn');
    if (errors.length > 0) {
      checks.push(
        check(
          'error',
          'Config',
          `${errors.length} error(s): ${errors.map((e) => e.message).join('; ')}`,
        ),
      );
    } else {
      checks.push(check('ok', 'Config', `valid (${warnings.length} warning(s))`));
    }
  }

  if (!dbPath || !existsSync(dbPath)) {
    checks.push(check('warn', 'Database', 'not created yet (run the bot once)'));
  } else {
    let db;
    try {
      db = new Database(dbPath, { readonly: true, fileMustExist: true });
      const integrity = db.pragma('integrity_check', { simple: true });
      if (integrity === 'ok') {
        checks.push(check('ok', 'Database integrity', 'ok'));
      } else {
        checks.push(check('error', 'Database integrity', String(integrity)));
      }

      try {
        const applied = db.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get().count;
        let expected = 0;
        try {
          expected = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).length;
        } catch {
          expected = applied;
        }
        checks.push(
          check(
            applied >= expected ? 'ok' : 'warn',
            'Migrations',
            `${applied}/${expected} applied`,
          ),
        );
      } catch {
        checks.push(check('warn', 'Migrations', 'schema_migrations table not found'));
      }
    } catch (err) {
      checks.push(check('error', 'Database', err.message));
    } finally {
      db?.close();
    }
  }

  const exitCode = checks.some((c) => c.status === 'error') ? 1 : 0;
  return { checks, exitCode };
}

export function formatDoctorReport(result) {
  const labels = { ok: '[OK]', warn: '[WARN]', error: '[ERROR]' };
  const lines = result.checks.map((c) => `${labels[c.status] ?? '[?]'} ${c.name}: ${c.detail}`);
  const errors = result.checks.filter((c) => c.status === 'error').length;
  const warnings = result.checks.filter((c) => c.status === 'warn').length;
  lines.push('', `Result: ${errors} error(s), ${warnings} warning(s)`);
  return lines.join('\n');
}
