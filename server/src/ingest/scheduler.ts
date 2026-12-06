import cron from 'node-cron';
import { getEvStatusProvider } from '../ev/status.js';
import { runEvStatus, runIngest } from './run.js';

const tz = 'Europe/Lisbon';
const safe = (job: Parameters<typeof runIngest>[0]) => () =>
  runIngest(job).catch((e) => console.error(`[scheduler] ${job} failed`, e));

export function startScheduler() {
  // Full refresh (DGEG + OSM + merge + EV chargers) nightly; DGEG prices refreshed through the day.
  cron.schedule('30 3 * * *', safe('all'), { timezone: tz });
  cron.schedule('0 7,13,20 * * *', safe('dgeg'), { timezone: tz });
  // Live EV status, only when a provider is configured.
  if (getEvStatusProvider()) {
    cron.schedule('*/2 * * * *', () => runEvStatus().catch((e) => console.error('[scheduler] ev-status failed', e)), {
      timezone: tz,
    });
  }
  console.log('[scheduler] started');
}
