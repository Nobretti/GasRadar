import { buildApp } from './api/app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { runIngest } from './ingest/run.js';
import { startScheduler } from './ingest/scheduler.js';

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
    }
  }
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
