import test from 'node:test';
import assert from 'node:assert/strict';

import { formatErrorForChannel } from '../src/core/errorHandler.js';

test('errorHandler: hata kanalı mesajı ham err.message ve stack sızdırmaz', () => {
  const err = new TypeError(
    'SQLITE_ERROR: no such column secret_path C:\\prod\\data\\supervisor.db',
  );
  const text = formatErrorForChannel(err);

  assert.match(text, /TypeError/);
  assert.doesNotMatch(text, /SQLITE_ERROR/);
  assert.doesNotMatch(text, /secret_path/);
  assert.doesNotMatch(text, /at /);
});

test('errorHandler: bilinen hata kodu varsa kısa kod eklenir', () => {
  const err = new Error('boom');
  err.code = 'E_BOOM';
  const text = formatErrorForChannel(err);

  assert.match(text, /E_BOOM/);
  assert.doesNotMatch(text, /boom/);
});
