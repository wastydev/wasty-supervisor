import test from 'node:test';
import assert from 'node:assert/strict';

import { makeCtx } from './helpers.js';
import { Scheduler } from '../src/core/scheduler.js';

test('scheduler: cron ifadesi zaman dilimiyle kurulur ve durdurulabilir', (t) => {
  const ctx = makeCtx();
  t.after(() => ctx.db.close());

  const scheduler = new Scheduler(ctx);
  t.after(() => scheduler.stop());

  const task = scheduler.cron(
    '0 4 * * *',
    { timezone: ctx.config.timezone, key: () => 'retention:test' },
    async () => {},
  );

  assert.equal(typeof task.stop, 'function');
  assert.equal(scheduler.tasks.length, 1);
  assert.notEqual(task.getStatus(), 'stopped');

  scheduler.stop();
  assert.equal(task.getStatus(), 'stopped');
});

test('scheduler: catchUp aynı run_key için ikinci kez çalışmaz', async (t) => {
  const ctx = makeCtx();
  t.after(() => ctx.db.close());

  const scheduler = new Scheduler(ctx);
  let runs = 0;
  scheduler.catchUp({
    key: () => 'daily:test-run-key',
    due: () => true,
    run: async () => {
      runs += 1;
    },
  });

  await scheduler.runCatchUp();
  await scheduler.runCatchUp();

  assert.equal(runs, 1);
  const row = ctx.db
    .prepare('SELECT COUNT(*) AS n FROM scheduler_runs WHERE run_key = ?')
    .get('daily:test-run-key');
  assert.equal(row.n, 1);
});
