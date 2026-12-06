import type { CheapestResponse, ConnectorCode, EvNearbyResponse, FuelCode, GeocodeResult, MetaResponse } from '@gasradar/shared';
import { API_URL } from '../config';

async function get<T>(path: string, params: Record<string, string | number | undefined> = {}, signal?: AbortSignal): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
  const url = `${API_URL}${path}${qs.size ? `?${qs}` : ''}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return res.json() as Promise<T>;
}

export const api = {
  cheapest: (
    p: { lat: number; lng: number; fuels: FuelCode[]; radiusKm: number; brands: string[] },
    signal?: AbortSignal,
  ) =>
    get<CheapestResponse>(
      '/v1/stations/cheapest',
      {
        lat: p.lat.toFixed(5),
        lng: p.lng.toFixed(5),
        fuels: p.fuels.join(','),
        radius_km: p.radiusKm,
        brands: p.brands.length ? p.brands.join(',') : undefined,
        limit: 30,
      },
      signal,
    ),
  evNearby: (
    p: { lat: number; lng: number; radiusKm: number; connectors: ConnectorCode[]; minKw: number },
    signal?: AbortSignal,
  ) =>
    get<EvNearbyResponse>(
      '/v1/ev/nearby',
      {
        lat: p.lat.toFixed(5),
        lng: p.lng.toFixed(5),
        radius_km: p.radiusKm,
        connectors: p.connectors.length ? p.connectors.join(',') : undefined,
        min_kw: p.minKw || undefined,
        limit: 30,
      },
      signal,
    ),
  meta: () => get<MetaResponse>('/v1/meta'),
  geocode: (q: string, near: { lat: number; lng: number } | null, signal?: AbortSignal) =>
    get<{ results: GeocodeResult[] }>(
      '/v1/geocode',
      { q, lat: near?.lat.toFixed(3), lng: near?.lng.toFixed(3) },
      signal,
    ).then((r) => r.results),
};
