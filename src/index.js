import 'dotenv/config';
import config from '../config.js';

import { createLogger } from './core/logger.js';
import { openDatabase, runMigrations } from './db/database.js';
import { createClient } from './core/client.js';
import { createContext } from './core/context.js';
import { Scheduler } from './core/scheduler.js';
import { validateConfig } from './core/validate.js';
import { loadCommands } from './loaders/commands.js';
import { loadEvents } from './loaders/events.js';
import { loadInteractionHandlers } from './loaders/interactions.js';
import { handleInteractionError, installProcessHandlers } from './core/errorHandler.js';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  // 1) Yapılandırma doğrulaması (erken ve anlaşılır hata).
  const issues = validateConfig(config);
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warn');
  if (errors.length) {
    console.error('Yapılandırma hataları:');
    for (const e of errors) console.error(`  - ${e.message}`);
    console.error('\nLütfen config.js ve .env dosyalarını düzenleyin.');
    process.exit(1);
  }

  const logger = createLogger({ level: process.env.LOG_LEVEL });
  for (const w of warnings) logger.warn(`Yapılandırma uyarısı: ${w.message}`);

  // 2) Veritabanı.
  const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'supervisor.db');
  const db = openDatabase(dbPath);
  const migrated = runMigrations(db);
  if (migrated.length) logger.info(`Uygulanan migration'lar: ${migrated.join(', ')}`);

  // 3) Client + servisler.
  const client = createClient(config);
  const ctx = createContext({ client, config, db, logger });
  ctx.reportError = (interaction, err) => handleInteractionError(interaction, err, ctx);
  ctx.commands = await loadCommands(path.join(__dirname, 'commands'));
  ctx.interactionHandlers = await loadInteractionHandlers(
    path.join(__dirname, 'interactions', 'handlers'),
  );

  // 4) Zamanlayıcı.
  ctx.scheduler = new Scheduler(ctx);

  // 5) Event'ler.
  const events = await loadEvents(path.join(__dirname, 'events'));
  for (const event of events) {
    const handler = (...args) => {
      Promise.resolve(event.execute(client, ctx, ...args)).catch((err) => {
        logger.error(`Event hatası (${event.name}):`, err);
      });
    };
    if (event.once) client.once(event.name, handler);
    else client.on(event.name, handler);
  }

  // 6) Graceful shutdown.
  let shuttingDown = false;
  const shutdown = async (code = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Kapatılıyor...');
    try {
      ctx.services.voice.closeStaleSegments(config.guild.id);
    } catch {
      /* ignore */
    }
    try {
      ctx.scheduler.stop();
    } catch {
      /* ignore */
    }
    try {
      await client.destroy();
    } catch {
      /* ignore */
    }
    try {
      db.close();
    } catch {
      /* ignore */
    }
    process.exit(code);
  };

  installProcessHandlers(ctx, shutdown);
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  // 7) Giriş.
  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    logger.error('DISCORD_TOKEN tanımlı değil (.env).');
    process.exit(1);
  }
  await client.login(token);
}

main().catch((err) => {
  console.error('Başlatma hatası:', err);
  process.exit(1);
});
