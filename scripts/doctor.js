/**
 * @description Supervisor teşhis scripti: env, config, SQLite bütünlüğü.
 * Kullanım: npm run doctor
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { runDoctor, formatDoctorReport } from '../src/core/doctor.js';

dotenv.config();
const { default: config } = await import('../config.js');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dbPath = process.env.DB_PATH || join(root, 'data', 'supervisor.db');

const result = runDoctor({ env: process.env, config, dbPath });
console.log(formatDoctorReport(result));
process.exit(result.exitCode);
