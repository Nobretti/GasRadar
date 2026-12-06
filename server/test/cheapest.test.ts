import { describe, expect, it, vi } from 'vitest';
import type { StationResult } from '@gasradar/shared';
import { findCheapest, type CheapestParams } from '../src/db/queries.js';

const station = (id: number, price: number | null, distance_m: number): StationResult => ({
  id, name: `S${id}`, brand: 'GALP', brand_label: 'GALP', address: null, locality: null,
  municipality: null, lat: 38.7, lng: -9.1, distance_m, price, fuel: price == null ? null : 'gasoleo_simples', reported_at: null, prices: [],
});

const base: CheapestParams = {
  lat: 38.72, lng: -9.14, fuels: ['gasoleo_simples'], radiusKm: 5, brands: null, limit: 20, includeUnpriced: false,
};

describe('findCheapest radius widening', () => {
  it('does not widen when stations are found', async () => {
    const q = vi.fn().mockResolvedValue([station(1, 1.7, 300)]);
    const res = await findCheapest(base, q);
    expect(q).toHaveBeenCalledTimes(1);
    expect(res).toMatchObject({ radius_km: 5, widened: false });
  });

  it('widens 5 -> 10 -> 20 until a priced station appears', async () => {
    const q = vi.fn(async (p: CheapestParams) => (p.radiusKm >= 20 ? [station(2, 1.6, 15000)] : []));
    const res = await findCheapest(base, q);
    expect(q.mock.calls.map((c) => c[0].radiusKm)).toEqual([5, 10, 20]);
    expect(res).toMatchObject({ radius_km: 20, widened: true });
    expect(res.stations).toHaveLength(1);
  });

  it('treats only-unpriced results as empty and keeps widening', async () => {
    const q = vi.fn(async (p: CheapestParams) =>
      p.radiusKm >= 10 ? [station(3, 1.65, 8000)] : [station(4, null, 100)],
    );
    const res = await findCheapest({ ...base, includeUnpriced: true }, q);
    expect(res.radius_km).toBe(10);
  });

  it('stops at the last step and returns empty', async () => {
    const q = vi.fn().mockResolvedValue([]);
    const res = await findCheapest({ ...base, radiusKm: 15 }, q);
    expect(q.mock.calls.map((c) => c[0].radiusKm)).toEqual([15, 20, 50]);
    expect(res).toMatchObject({ radius_km: 50, widened: true, stations: [] });
  });

  it('passes brand filters through', async () => {
    const q = vi.fn().mockResolvedValue([station(1, 1.7, 300)]);
    await findCheapest({ ...base, brands: ['GALP', 'BP'] }, q);
    expect(q.mock.calls[0][0].brands).toEqual(['GALP', 'BP']);
  });
});

describe('toResult (multi-fuel rows)', () => {
  it('picks the cheapest requested fuel as the headline price', async () => {
    const { toResult } = await import('../src/db/queries.js');
    const r = toResult({
      id: 1, name: 'X', brand: 'GALP', brand_raw: 'GALP', address: null, locality: null, municipality: null,
      lat: 38.7, lng: -9.1, distance_m: 1234.6, price: 1.6,
      prices: [
        { fuel: 'gasolina_95', price: '1.799', reported_at: '2026-12-01T10:00:00Z' },
        { fuel: 'gasoleo_simples', price: '1.659', reported_at: '2026-12-02T10:00:00Z' },
      ],
    });
    expect(r.price).toBe(1.659);
    expect(r.fuel).toBe('gasoleo_simples');
    expect(r.prices.map((p) => p.fuel)).toEqual(['gasoleo_simples', 'gasolina_95']);
    expect(r.distance_m).toBe(1235);
  });

  it('handles stations without prices', async () => {
    const { toResult } = await import('../src/db/queries.js');
    const r = toResult({
      id: 2, name: 'Y', brand: 'BP', brand_raw: null, address: null, locality: null, municipality: null,
      lat: 38.7, lng: -9.1, distance_m: 10, price: null, prices: null,
    });
    expect(r).toMatchObject({ price: null, fuel: null, reported_at: null, prices: [], brand_label: 'BP' });
  });
});
