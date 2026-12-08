import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pool } from '../db/pool.js';
import { migrate } from '../db/migrate.js';
import { ingestDgeg } from './dgeg.js';
import { ingestOsm } from './osm.js';
import { mergeOsm } from './merge.js';
import { ingestOcm } from './ocm.js';
import { getEvStatusProvider, ingestEvStatus } from '../ev/status.js';

export type IngestJob = 'dgeg' | 'osm' | 'ev' | 'all';

/** Live EV status: frequent and lightweight, so it is not logged in ingest_runs. */
export async function runEvStatus(): Promise<void> {
  const provider = getEvStatusProvider();
  if (!provider) return;
  const r = await ingestEvStatus(provider);
  console.log(`[ev-status] ${provider.name}: ${r.readings} readings, ${r.stored} stored`);
}

let running = false;

export async function runIngest(job: IngestJob): Promise<void> {
  if (running) {
    console.warn(`[ingest] ${job} skipped: another ingest is running`);
    return;
  }
  running = true;
  const { rows } = await pool.query<{ id: number }>('INSERT INTO ingest_runs (source) VALUES ($1) RETURNING id', [job]);
  const runId = rows[0].id;
  const stats: Record<string, unknown> = {};
  try {
    if (job === 'ev') {
      stats.ev = await ingestOcm();
      await pool.query('UPDATE ingest_runs SET finished_at=now(), ok=true, stats=$2 WHERE id=$1', [runId, stats]);
      return;
    }
    const dgeg = job === 'dgeg' || job === 'all' ? await ingestDgeg() : null;
    if (dgeg) stats.dgeg = dgeg;
    if (job === 'osm' || job === 'all') {
      stats.osm = await ingestOsm();
      stats.merge = await mergeOsm();
      if (job === 'all') {
        // EV failures must not mark the fuel refresh as failed.
        try {
          stats.ev = await ingestOcm();
        } catch (e) {
          console.error('[ingest] ev failed', e);
          stats.ev = { error: String(e) };
        }
      }
    } else if (dgeg && (dgeg.newStations > 0 || dgeg.removedStale > 0)) {
      // Re-link only when the set of DGEG stations changed: new ones absorb OSM-only duplicates,
      // removed ones let OSM stations show again. The merge rewrites every station, so it does
      // not run on the frequent price-only refreshes.
      const { rows: c } = await pool.query('SELECT count(*)::int AS n FROM osm_stations');
      if (c[0].n > 0) stats.merge = await mergeOsm();
    }
    await pool.query('UPDATE ingest_runs SET finished_at=now(), ok=true, stats=$2 WHERE id=$1', [runId, stats]);
  } catch (e) {
    await pool.query('UPDATE ingest_runs SET finished_at=now(), ok=false, stats=$2 WHERE id=$1', [
      runId,
      { ...stats, error: String(e) },
    ]);
    throw e;
  } finally {
    running = false;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const arg = process.argv[2] ?? 'all';
  migrate()
    .then(() => (arg === 'ev-status' ? runEvStatus() : runIngest(arg as IngestJob)))
    .then(() => pool.end())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
