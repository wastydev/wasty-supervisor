/**
 * @description Kayıt logParser regex'lerini örnek metinle sınar.
 * Kullanım: npm run parser:test -- "✅ <@111...> tarafından <@222...> kayıt edildi."
 */
import dotenv from 'dotenv';
import { extractLogIds } from '../src/utils/logParserTest.js';

dotenv.config();
const { default: config } = await import('../config.js');
const parser = config.xp?.register?.logParser || {};

const SAMPLE_STAFF = '111111111111111111';
const SAMPLE_MEMBER = '222222222222222222';
const fallback = String(parser.exampleTemplate || '')
  .replace('STAFF_ID', SAMPLE_STAFF)
  .replace('MEMBER_ID', SAMPLE_MEMBER);
const sampleText = process.argv.slice(2).join(' ') || fallback;

const result = extractLogIds(parser, sampleText);
console.log(`Örnek: ${sampleText}`);
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
