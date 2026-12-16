import test from 'node:test';
import assert from 'node:assert/strict';

import { DiscordAdapter } from '../src/core/discordClient.js';
import { baseConfig } from './helpers.js';
import { openDatabase, runMigrations } from '../src/db/database.js';
import { createContext } from '../src/core/context.js';

// Kayıtçı logger: çağrılan seviye ve argümanları tutar.
function makeRecordingLogger() {
  const calls = [];
  const logger = {
    warn(...args) {
      calls.push({ level: 'warn', args });
    },
    error(...args) {
      calls.push({ level: 'error', args });
    },
  };
  return { logger, calls };
}

// guilds.cache'e eklenecek sahte guild (kanal fetch'i fırlatır).
function makeThrowingChannelFetch() {
  const guild = {
    channels: {
      fetch: async () => {
        throw new Error('kanal eris yok');
      },
    },
  };
  const client = { guilds: { cache: new Map([['g1', guild]]) } };
  const config = { guild: { id: 'g1' } };
  return { client, config };
}

test('DiscordAdapter: üçüncü parametre logger, verilmezse null', () => {
  const config = { guild: { id: 'g1' } };
  const adapter = new DiscordAdapter({}, config);
  assert.equal(adapter.logger, null);
  const logger = { warn() {}, error() {} };
  const adapterWithLogger = new DiscordAdapter({}, config, logger);
  assert.equal(adapterWithLogger.logger, logger);
});

test('DiscordAdapter: sendMessage hata fırladığında logger.warn çağrılır, channelId ve hata mesajı bağlamda, null döner', async () => {
  const { client, config } = makeThrowingChannelFetch();
  const { logger, calls } = makeRecordingLogger();
  const adapter = new DiscordAdapter(client, config, logger);

  const result = await adapter.sendMessage('chan1', { content: 'test' });
  assert.equal(result, null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].level, 'warn');
  const [detail, info] = calls[0].args;
  assert.ok(typeof detail === 'string');
  assert.ok(detail.includes('channelId=chan1'));
  assert.ok(detail.includes('kanal eris yok'));
  assert.equal(info.channelId, 'chan1');
  assert.equal(info.error, 'kanal eris yok');
});

test('DiscordAdapter: logger sadece error içeriyorsa logger.error çağrılır', async () => {
  const { client, config } = makeThrowingChannelFetch();
  const calls = [];
  const logger = {
    error(...args) {
      calls.push({ level: 'error', args });
    },
  };
  const adapter = new DiscordAdapter(client, config, logger);

  const result = await adapter.sendMessage('chan1', { content: 'test' });
  assert.equal(result, null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].level, 'error');
  assert.ok(calls[0].args[0].includes('channelId=chan1'));
  assert.ok(calls[0].args[0].includes('kanal eris yok'));
});

test('DiscordAdapter: editMessage hata fırladığında channelId/messageId bağlamıyla loglanır, null döner', async () => {
  const channel = {
    messages: {
      fetch: async () => {
        throw new Error('mesaj eris yok');
      },
    },
  };
  const guild = { channels: { fetch: async () => channel } };
  const client = { guilds: { cache: new Map([['g1', guild]]) } };
  const config = { guild: { id: 'g1' } };
  const { logger, calls } = makeRecordingLogger();
  const adapter = new DiscordAdapter(client, config, logger);

  const result = await adapter.editMessage('chan1', 'msg1', { content: 'test' });
  assert.equal(result, null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].level, 'warn');
  const [detail, info] = calls[0].args;
  assert.ok(detail.includes('channelId=chan1'));
  assert.ok(detail.includes('messageId=msg1'));
  assert.ok(detail.includes('mesaj eris yok'));
  assert.equal(info.channelId, 'chan1');
  assert.equal(info.messageId, 'msg1');
  assert.equal(info.error, 'mesaj eris yok');
});

test('DiscordAdapter: logger yoksa console.warn fallback kullanılır', async () => {
  const { client, config } = makeThrowingChannelFetch();
  const originalWarn = console.warn;
  const calls = [];
  console.warn = (...args) => {
    calls.push(args);
  };
  try {
    const adapter = new DiscordAdapter(client, config);
    const result = await adapter.sendMessage('chan1', { content: 'test' });
    assert.equal(result, null);
    assert.equal(calls.length, 1);
    assert.ok(calls[0][0].includes('channelId=chan1'));
    assert.ok(calls[0][0].includes('kanal eris yok'));
  } finally {
    console.warn = originalWarn;
  }
});

test('context: createContext DiscordAdapter ile logger geçer', () => {
  const config = baseConfig();
  const db = openDatabase(':memory:');
  runMigrations(db);
  const sentinelLogger = { info() {}, warn() {}, error() {}, debug() {} };
  try {
    const ctx = createContext({ client: {}, config, db, logger: sentinelLogger });
    assert.equal(ctx.services.discord.logger, sentinelLogger);
  } finally {
    db.close();
  }
});
