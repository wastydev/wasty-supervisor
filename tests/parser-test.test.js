import test from 'node:test';
import assert from 'node:assert/strict';

import { extractLogIds } from '../src/utils/logParserTest.js';

test('extractLogIds: örnek şablon staff ve member ID çıkarır', () => {
  const parser = {
    staffIdPattern: '<@!?(\\d+)>',
    memberIdPattern: '(?:Kayıt edilen:|tarafından)\\s*<@!?(\\d+)>',
  };
  const result = extractLogIds(
    parser,
    '✅ <@111111111111111111> tarafından <@222222222222222222> kayıt edildi.',
  );
  assert.deepEqual(result, {
    ok: true,
    staffId: '111111111111111111',
    memberId: '222222222222222222',
  });
});

test('extractLogIds: eşleşmeyen, aynı kullanıcı ve bozuk regex durumları', () => {
  assert.equal(
    extractLogIds({ staffIdPattern: '<@(\\d+)>', memberIdPattern: 'x(\\d+)' }, 'alakasız').ok,
    false,
  );
  assert.equal(
    extractLogIds({ staffIdPattern: '<@(\\d+)>', memberIdPattern: '<@(\\d+)>' }, '<@123> <@123>')
      .reason,
    'same_user',
  );
  assert.equal(
    extractLogIds({ staffIdPattern: '([', memberIdPattern: '(\\d+)' }, '123').reason,
    'invalid_regex',
  );
});
