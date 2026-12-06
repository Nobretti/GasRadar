import { describe, expect, it, vi } from 'vitest';
import type { EvConnector, EvStationResult } from '@gasradar/shared';
import { DEFAULT_CAR, estimateChargeMinutes, formatChargeTime } from '@gasradar/shared/chargeTime';
import { connectorCode, mapOcmPoi, type OcmPoi, type OcmReference } from '../src/ingest/ocm.js';
import { findNearbyChargers, toEvResult, widenSearch, type ChargerParams } from '../src/db/queries.js';

const ref: OcmReference = {
  operators: new Map([
    [1, '(Unknown Operator)'],
    [2, 'Galp Electric'],
  ]),
  connectionTypes: new Map([
    [25, 'Type 2 (Socket Only)'],
    [33, 'CCS (Type 2)'],
    [9999, 'Something Combo'],
  ]),
  usageTypes: new Map([
    [1, 'Public'],
    [2, 'Private - Restricted Access'],
  ]),
  notOperational: new Set([100, 150, 200]),
};

const poi = (over: Partial<OcmPoi> = {}): OcmPoi => ({
  ID: 42,
  OperatorID: 2,
  UsageTypeID: 1,
  StatusTypeID: 50,
  UsageCost: ' 0,35 €/kWh ',
  AddressInfo: { Title: 'Galp Amoreiras', AddressLine1: 'Av. X', Town: 'Lisboa', Postcode: '1070', Latitude: 38.72, Longitude: -9.16 },
  Connections: [
    { ConnectionTypeID: 25, CurrentTypeID: 20, PowerKW: 22, Quantity: 2 },
    { ConnectionTypeID: 33, CurrentTypeID: 30, PowerKW: 150, Quantity: 1 },
  ],
  ...over,
});

describe('mapOcmPoi', () => {
  it('maps station fields and sorts connectors fastest first', () => {
    const s = mapOcmPoi(poi(), ref)!;
    expect(s).toMatchObject({ ocmId: 42, name: 'Galp Amoreiras', operator: 'Galp Electric', locality: 'Lisboa', usageCost: '0,35 €/kWh' });
    expect(s.connectors).toEqual([
      { connector: 'ccs2', current: 'DC', power_kw: 150, quantity: 1 },
      { connector: 'type2', current: 'AC', power_kw: 22, quantity: 2 },
    ]);
  });

  it('skips non-operational, private and out-of-Portugal stations', () => {
    expect(mapOcmPoi(poi({ StatusTypeID: 150 }), ref)).toBeNull();
    expect(mapOcmPoi(poi({ UsageTypeID: 2 }), ref)).toBeNull();
    expect(mapOcmPoi(poi({ AddressInfo: { Latitude: 48.8, Longitude: 2.3 } }), ref)).toBeNull();
  });

  it('drops placeholder operators and non-operational connectors', () => {
    const s = mapOcmPoi(
      poi({ OperatorID: 1, Connections: [{ ConnectionTypeID: 25, PowerKW: 7.4 }, { ConnectionTypeID: 33, PowerKW: 50, StatusTypeID: 100 }] }),
      ref,
    )!;
    expect(s.operator).toBeNull();
    expect(s.connectors.map((c) => c.connector)).toEqual(['type2']);
  });

  it('derives power from amps and voltage when PowerKW is missing', () => {
    const s = mapOcmPoi(poi({ Connections: [{ ConnectionTypeID: 25, CurrentTypeID: 20, Amps: 32, Voltage: 400 }] }), ref)!;
    expect(s.connectors[0].power_kw).toBe(22.2);
  });

  it('infers connector and current from the title when the ID is unknown', () => {
    expect(connectorCode(9999, 'Something Combo')).toBe('ccs2');
    expect(connectorCode(null)).toBe('other');
    const s = mapOcmPoi(poi({ Connections: [{ ConnectionTypeID: 9999, PowerKW: 60 }] }), ref)!;
    expect(s.connectors[0]).toMatchObject({ connector: 'ccs2', current: 'DC' });
  });
});

describe('estimateChargeMinutes', () => {
  const ac22: EvConnector = { connector: 'type2', current: 'AC', power_kw: 22, quantity: 1 };
  const dc150: EvConnector = { connector: 'ccs2', current: 'DC', power_kw: 150, quantity: 1 };

  it('limits AC to the car on-board charger', () => {
    // 60 kWh × 60% = 36 kWh at min(22, 11) × 0.9 = 9.9 kW → 218 min
    expect(estimateChargeMinutes([ac22], DEFAULT_CAR)).toMatchObject({ minutes: 218, connector: 'type2', power_kw: 9.9 });
  });

  it('limits DC to the car peak with an average taper', () => {
    // 36 kWh at min(150, 100) × 0.8 = 80 kW → 27 min
    expect(estimateChargeMinutes([ac22, dc150], DEFAULT_CAR)).toMatchObject({ minutes: 27, connector: 'ccs2' });
  });

  it('respects the allowed connectors and unknown power', () => {
    expect(estimateChargeMinutes([ac22, dc150], DEFAULT_CAR, ['type2'])?.connector).toBe('type2');
    expect(estimateChargeMinutes([{ ...dc150, power_kw: null }], DEFAULT_CAR)).toBeNull();
  });

  it('formats durations', () => {
    expect(formatChargeTime(27)).toBe('27 min');
    expect(formatChargeTime(60)).toBe('1 h');
    expect(formatChargeTime(218)).toBe('3 h 38');
  });
});

describe('EV queries', () => {
  const st = (id: number): EvStationResult => ({
    id, name: `E${id}`, operator: null, address: null, locality: null, lat: 38.7, lng: -9.1, distance_m: 100,
    max_power_kw: 22, connectors: [], usage_cost: null, live: null,
  });
  const base: ChargerParams = { lat: 38.72, lng: -9.14, radiusKm: 5, connectors: null, minKw: 0, limit: 30 };

  it('widenSearch stops at the first radius with results', async () => {
    const q = vi.fn(async (r: number) => (r >= 10 ? [r] : []));
    expect(await widenSearch(5, q, (rows) => rows.length > 0)).toEqual({ radius_km: 10, widened: true, rows: [10] });
  });

  it('findNearbyChargers widens until a charger is found and passes filters through', async () => {
    const q = vi.fn(async (p: ChargerParams) => (p.radiusKm >= 20 ? [st(1)] : []));
    const res = await findNearbyChargers({ ...base, connectors: ['ccs2'], minKw: 50 }, q);
    expect(q.mock.calls.map((c) => c[0].radiusKm)).toEqual([5, 10, 20]);
    expect(q.mock.calls[0][0]).toMatchObject({ connectors: ['ccs2'], minKw: 50 });
    expect(res).toMatchObject({ radius_km: 20, widened: true });
  });

  it('toEvResult converts numeric strings and live status', () => {
    const r = toEvResult({
      ...st(3),
      distance_m: 99.6,
      max_power_kw: '150.0',
      connectors: [{ connector: 'ccs2', current: 'DC', power_kw: '150.0', quantity: 1 }],
      live: { available: 1, occupied: 1, out_of_service: 0, total: 2, source: 'test', observed_at: '2026-12-06T10:00:00Z' },
    });
    expect(r).toMatchObject({ distance_m: 100, max_power_kw: 150, live: { available: 1, observed_at: '2026-12-06T10:00:00.000Z' } });
    expect(r.connectors[0].power_kw).toBe(150);
  });
});
