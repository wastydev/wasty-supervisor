// PM2 ekosistem dosyası.
// ÖNEMLİ: SQLite + Discord event handler'ları tek proses gerektirir.
// Cluster modu KULLANMAYIN (instances: 1, exec_mode: 'fork').
const fs = require('node:fs');
const path = require('node:path');
fs.mkdirSync(path.join(__dirname, 'data', 'logs'), { recursive: true });

module.exports = {
  apps: [
    {
      name: 'supervisor-bot',
      script: 'src/index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      min_uptime: '30s',
      max_memory_restart: '300M',
      restart_delay: 3000,
      env: {
        NODE_ENV: 'production',
      },
      out_file: './data/logs/out.log',
      error_file: './data/logs/error.log',
      merge_logs: true,
      time: true,
    },
  ],
};
