import test from 'node:test';
import assert from 'node:assert/strict';

import { Logger } from '../src/core/logger.js';

test('logger: json formatı yapılandırılmış satır üretir', () => {
  const captured = [];
  const original = console.log;
  console.log = (line) => captured.push(line);
  try {
    const logger = new Logger({ level: 'info', format: 'json' });
    logger.info('merhaba', { a: 1 });
    logger.debug('gizli');
  } finally {
    console.log = original;
  }

  assert.equal(captured.length, 1);
  const parsed = JSON.parse(captured[0]);
  assert.equal(parsed.level, 'info');
  assert.match(parsed.message, /^merhaba \{/);
  assert.ok(!Number.isNaN(Date.parse(parsed.time)));
});

test('logger: metin formatı varsayılan olarak korunur', () => {
  const captured = [];
  const original = console.warn;
  console.warn = (line) => captured.push(line);
  try {
    const logger = new Logger({ level: 'info', format: 'text' });
    logger.warn('dikkat');
  } finally {
    console.warn = original;
  }
  assert.match(captured[0], /^\[.*\] \[WARN\] dikkat$/);
});
