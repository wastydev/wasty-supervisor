/**
 * @description Yedek doğrulama / restore tatbikatı. En son yedeği (veya
 * argümanla verilen dosyayı) salt okunur açıp bütünlük ve tablo sayılarını
 * kontrol eder. Kullanım: npm run backup:verify [dosya]
 */
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { verifyBackup } from '../src/utils/backupVerify.js';

dotenv.config();

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let target = process.argv[2];

if (!target) {
  const dir = process.env.BACKUP_DIR || join(root, 'data', 'backups');
  if (!existsSync(dir)) {
    console.error(`Yedek klasörü bulunamadı: ${dir}`);
    process.exit(1);
  }
  const files = readdirSync(dir)
    .filter((f) => f.startsWith('supervisor-') && f.endsWith('.db'))
    .sort();
  if (files.length === 0) {
    console.error('Doğrulanacak yedek bulunamadı.');
    process.exit(1);
  }
  target = join(dir, files[files.length - 1]);
}

try {
  const result = verifyBackup(target);
  console.log(`Backup doğrulandı: ${target}`);
  console.log(`Bütünlük: ${result.integrity}`);
  for (const [table, count] of Object.entries(result.tables)) {
    console.log(`  ${table}: ${count ?? 'yok'}`);
  }
  process.exit(0);
} catch (err) {
  console.error(`Backup doğrulanamadı: ${err.message}`);
  process.exit(1);
}
