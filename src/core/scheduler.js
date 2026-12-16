import cron from 'node-cron';

// Zamanlanmış görev yöneticisi: cron + aralık görevleri ve
// scheduler_runs tablosuyla idempotent çalışma garantisi.
export class Scheduler {
  constructor(ctx) {
    this.ctx = ctx;
    this.db = ctx.db;
    this.tasks = [];
    this.intervals = [];
    this.catchUpJobs = [];
  }

  // Cron görevi. key(now) benzersiz çalışma anahtarı üretir.
  cron(expr, { timezone, key }, fn) {
    const task = cron.schedule(
      expr,
      () => this._runGuarded(key, fn),
      timezone ? { timezone } : undefined,
    );
    this.tasks.push(task);
    return task;
  }

  interval(ms, fn) {
    const handle = setInterval(() => {
      Promise.resolve()
        .then(() => fn(Date.now()))
        .catch((err) => this.ctx.logger.error('Aralık görevi hatası:', err));
    }, ms);
    if (handle.unref) handle.unref();
    this.intervals.push(handle);
    return handle;
  }

  // Kaçırılan görevler için başlangıçta çalıştırılır.
  catchUp({ key, due, run }) {
    this.catchUpJobs.push({ key, due, run });
  }

  async runCatchUp(now = Date.now()) {
    for (const job of this.catchUpJobs) {
      const runKey = job.key(now);
      const exists = this.db.prepare('SELECT 1 FROM scheduler_runs WHERE run_key = ?').get(runKey);
      if (exists) continue;
      if (!job.due(now)) continue;
      await this._runGuarded(job.key, job.run, now);
    }
  }

  async _runGuarded(key, fn, now = Date.now()) {
    const runKey = key(now);
    const exists = this.db.prepare('SELECT 1 FROM scheduler_runs WHERE run_key = ?').get(runKey);
    if (exists) return false;
    try {
      await fn(now);
    } catch (err) {
      this.ctx.logger.error(`Zamanlanmış görev hatası (${runKey}):`, err);
      return false;
    }
    this.db
      .prepare('INSERT OR IGNORE INTO scheduler_runs (run_key, ran_at) VALUES (?, ?)')
      .run(runKey, now);
    return true;
  }

  stop() {
    for (const t of this.tasks) t.stop();
    for (const h of this.intervals) clearInterval(h);
    this.tasks = [];
    this.intervals = [];
  }
}
