import { buildApp } from './api/app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { runIngest } from './ingest/run.js';
import { startScheduler } from './ingest/scheduler.js';

/** Longest gap between scheduled price runs (20:00 → 07:00) plus slack. */
const STALE_AFTER_H = 12;

try {
  await migrate();
} catch (e) {
  if (String(e).includes('postgis')) {
    console.error(
      '[startup] The database has no PostGIS extension. Use a PostGIS image (locally: docker compose; on Railway: a PostGIS template, not the plain Postgres one).',
    );
  }
  throw e;
}

const app = await buildApp();
await app.listen({ port: config.port, host: config.host });

if (config.runScheduler) {
  startScheduler();
  // Fresh deploy: fill the database now rather than at the next scheduled run.
  if (config.ingestOnEmpty) {
    const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM stations');
    if (rows[0].n === 0) {
      app.log.info('[startup] no stations yet: running the first full ingest in the background');
      runIngest('all').catch((e) => app.log.error(e, '[startup] first ingest failed'));
    } else {
      // Catch up after downtime or a redeploy: prices older than the gap between scheduled runs
      // (07:00, 13:00, 20:00) are refreshed now instead of at the next run.
      const { rows: last } = await pool.query<{ t: Date | null }>(
        "SELECT max(finished_at) AS t FROM ingest_runs WHERE ok AND source <> 'ev'",
      );
      const ageH = last[0].t ? (Date.now() - last[0].t.getTime()) / 3_600_000 : Infinity;
      if (ageH > STALE_AFTER_H) {
        app.log.info(`[startup] fuel prices are ${ageH.toFixed(1)} h old: refreshing DGEG prices in the background`);
        runIngest('dgeg').catch((e) => app.log.error(e, '[startup] catch-up ingest failed'));
      }
    }
  }
}

if (!config.runScheduler) {
  app.log.warn('[scheduler] off: prices will not refresh. Set RUN_SCHEDULER=true on the API service.');
}

// Railway (and Docker) stop containers with SIGTERM: finish in-flight requests, then exit.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    app.log.info(`${signal} received, shutting down`);
    await app.close();
    await pool.end();
    process.exit(0);
  });
}
