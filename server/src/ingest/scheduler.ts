import cron from 'node-cron';
import { getEvStatusProvider } from '../ev/status.js';
import { runEvStatus, runIngest } from './run.js';

const tz = 'Europe/Lisbon';
const safe = (job: Parameters<typeof runIngest>[0]) => () =>
  runIngest(job).catch((e) => console.error(`[scheduler] ${job} failed`, e));

/**
 * DGEG prices: every 30 minutes by day, hourly by night, so a price a station reports reaches
 * the app within about 30 minutes. A run is ~21 requests to DGEG and writes only what changed.
 */
const DGEG_DAY = '0,30 6-23 * * *';
const DGEG_NIGHT = '0 0-5 * * *';
/** Full refresh (DGEG + OSM + merge + EV chargers), half an hour clear of the hourly DGEG run. */
const FULL = '30 3 * * *';

export function startScheduler() {
  cron.schedule(FULL, safe('all'), { timezone: tz });
  cron.schedule(DGEG_DAY, safe('dgeg'), { timezone: tz });
  cron.schedule(DGEG_NIGHT, safe('dgeg'), { timezone: tz });
  // Live EV status, only when a provider is configured.
  if (getEvStatusProvider()) {
    cron.schedule('*/2 * * * *', () => runEvStatus().catch((e) => console.error('[scheduler] ev-status failed', e)), {
      timezone: tz,
    });
  }
  console.log('[scheduler] started');
}
