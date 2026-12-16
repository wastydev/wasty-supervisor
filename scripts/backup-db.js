import 'dotenv/config';
import config from '../config.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupDatabase } from '../src/utils/backup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  if (config.backup && config.backup.enabled === false) {
    console.log('Yedekleme config.backup.enabled = false olduğu için atlandı.');
    return;
  }

  const dbPath = path.resolve(
    process.env.DB_PATH || path.join(__dirname, '..', 'data', 'supervisor.db'),
  );
  const dir = path.resolve(__dirname, '..', config.backup?.dir || './data/backups');
  const retention = config.backup?.retentionCount || 7;

  const { dest, removed } = await backupDatabase({
    dbPath,
    dir,
    retention,
    prefix: 'supervisor',
  });

  console.log(`✅ Yedek oluşturuldu ve doğrulandı: ${dest}`);
  for (const file of removed) {
    console.log(`🗑 Eski yedek silindi: ${file}`);
  }
}

main().catch((err) => {
  console.error('Yedekleme hatası:', err.message);
  process.exit(1);
});
