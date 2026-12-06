// Charge-time estimate for electric mode. Pure: used by the app, tested by the server's vitest.
import type { ConnectorCode, EvConnector } from './types';

export interface CarProfile {
  batteryKwh: number; // usable capacity
  fromPct: number; // state of charge on arrival
  toPct: number; // target state of charge
  maxAcKw: number; // on-board charger limit
  maxDcKw: number; // peak DC rate
}

export const DEFAULT_CAR: CarProfile = { batteryKwh: 60, fromPct: 20, toPct: 80, maxAcKw: 11, maxDcKw: 100 };

// AC loses ~10% in the on-board charger. DC averages ~80% of its peak between 20 and 80%
// because the car tapers the rate as the battery fills.
const AC_FACTOR = 0.9;
const DC_FACTOR = 0.8;

export interface ChargeEstimate {
  minutes: number;
  power_kw: number; // effective rate used
  connector: ConnectorCode;
}

/**
 * Estimate the time to charge `car` from fromPct to toPct at the fastest usable connector.
 * `allowed` limits the connectors considered (empty = any). Returns null when no
 * connector has a known power.
 */
export function estimateChargeMinutes(
  connectors: EvConnector[],
  car: CarProfile,
  allowed: ConnectorCode[] = [],
): ChargeEstimate | null {
  const energyKwh = (car.batteryKwh * Math.max(0, car.toPct - car.fromPct)) / 100;
  let best: ChargeEstimate | null = null;
  for (const c of connectors) {
    if (c.power_kw == null || c.power_kw <= 0) continue;
    if (allowed.length && !allowed.includes(c.connector)) continue;
    const dc = c.current === 'DC';
    const rate = Math.min(c.power_kw, dc ? car.maxDcKw : car.maxAcKw) * (dc ? DC_FACTOR : AC_FACTOR);
    if (rate <= 0) continue;
    const minutes = Math.max(1, Math.round((energyKwh / rate) * 60));
    if (!best || minutes < best.minutes) best = { minutes, power_kw: Math.round(rate * 10) / 10, connector: c.connector };
  }
  return best;
}

export function formatChargeTime(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}
