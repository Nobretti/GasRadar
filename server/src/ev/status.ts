// Live charger status ("3 de 4 livres"): a slot for a real-time source.
//
// No provider ships yet. Portugal's MOBI.E network shares connector status through OCPI
// only with registered operators / service providers. Once you have access, implement
// EvStatusProvider, register it below and set EV_STATUS_PROVIDER to its name.
import { config } from '../config.js';
import { pool } from '../db/pool.js';

export interface EvStatusReading {
  ocmId: number; // matches ev_stations.ocm_id
  available: number;
  occupied: number;
  out_of_service: number;
  total: number;
  observedAt?: Date; // defaults to now
}

export interface EvStatusProvider {
  name: string;
  fetchStatuses(): Promise<EvStatusReading[]>;
}

const providers = new Map<string, () => EvStatusProvider>();

export function registerEvStatusProvider(name: string, factory: () => EvStatusProvider) {
  providers.set(name, factory);
}

/** The configured provider, or null when none is set (the default). */
export function getEvStatusProvider(): EvStatusProvider | null {
  if (!config.evStatusProvider) return null;
  const factory = providers.get(config.evStatusProvider);
  if (!factory) {
    console.warn(`[ev-status] unknown provider "${config.evStatusProvider}"`);
    return null;
  }
  return factory();
}

export async function ingestEvStatus(provider: EvStatusProvider): Promise<{ readings: number; stored: number }> {
  const readings = await provider.fetchStatuses();
  let stored = 0;
  for (const r of readings) {
    const res = await pool.query(
      `INSERT INTO ev_status (ev_station_id, available, occupied, out_of_service, total, source, observed_at)
       SELECT id, $2, $3, $4, $5, $6, $7 FROM ev_stations WHERE ocm_id = $1
       ON CONFLICT (ev_station_id) DO UPDATE SET
         available=EXCLUDED.available, occupied=EXCLUDED.occupied, out_of_service=EXCLUDED.out_of_service,
         total=EXCLUDED.total, source=EXCLUDED.source, observed_at=EXCLUDED.observed_at`,
      [r.ocmId, r.available, r.occupied, r.out_of_service, r.total, provider.name, r.observedAt ?? new Date()],
    );
    stored += res.rowCount ?? 0;
  }
  return { readings: readings.length, stored };
}
