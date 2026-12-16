// Hafif, seviyeli konsol logger'ı. PM2 altında zaman damgalı çıktı verir.

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

function parseLevel(value) {
  const v = String(value || 'info').toLowerCase();
  return LEVELS[v] !== undefined ? v : 'info';
}

export class Logger {
  constructor(options = {}) {
    this.level = parseLevel(options.level || process.env.LOG_LEVEL);
    this.threshold = LEVELS[this.level];
    this.format = String(options.format || process.env.LOG_FORMAT || 'text').toLowerCase();
  }

  _write(level, args) {
    if (LEVELS[level] > this.threshold) return;
    const ts = new Date().toISOString();
    const parts = args.map((a) =>
      a instanceof Error ? a.stack || a.message : typeof a === 'string' ? a : safeStringify(a),
    );
    const line =
      this.format === 'json'
        ? JSON.stringify({ time: ts, level, message: parts.join(' ') })
        : `[${ts}] [${level.toUpperCase()}] ${parts.join(' ')}`;
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  error(...args) {
    this._write('error', args);
  }
  warn(...args) {
    this._write('warn', args);
  }
  info(...args) {
    this._write('info', args);
  }
  debug(...args) {
    this._write('debug', args);
  }
}

function safeStringify(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function createLogger(options) {
  return new Logger(options);
}
