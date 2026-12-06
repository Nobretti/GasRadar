import { LRUCache } from 'lru-cache';
import type { GeocodeResult } from '@gasradar/shared';
import { config } from '../config.js';

const cache = new LRUCache<string, GeocodeResult[]>({ max: 5000, ttl: 24 * 3600 * 1000 });

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    district?: string;
    county?: string;
    state?: string;
    postcode?: string;
    countrycode?: string;
  };
}

export function formatFeature(f: PhotonFeature): GeocodeResult {
  const p = f.properties;
  const street = [p.street, p.housenumber].filter(Boolean).join(' ');
  const label = p.name || street || p.city || 'Local';
  const parts = [p.name && street ? street : null, p.district, p.city, p.county ?? p.state].filter(
    (x, i, a): x is string => !!x && x !== label && a.indexOf(x) === i,
  );
  return {
    label,
    sublabel: parts.join(', ') || null,
    lng: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
  };
}

/** Autocomplete-friendly geocoding via Photon (OSM data), restricted to Portugal. */
export async function geocode(q: string, near?: { lat: number; lng: number }): Promise<GeocodeResult[]> {
  const key = `${q.toLowerCase()}|${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const qs = new URLSearchParams({ q, limit: '15', lang: 'default' });
  // Bounding box covering mainland Portugal, Madeira and Azores.
  qs.set('bbox', '-31.5,32.3,-6.1,42.2');
  if (near) {
    qs.set('lat', String(near.lat));
    qs.set('lon', String(near.lng));
  }
  const res = await fetch(`${config.photonUrl}?${qs}`, {
    headers: { 'User-Agent': config.userAgent },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`geocoder HTTP ${res.status}`);
  const body = (await res.json()) as { features: PhotonFeature[] };
  const seen = new Set<string>();
  const results = body.features
    .filter((f) => f.properties.countrycode === 'PT')
    .map(formatFeature)
    .filter((r) => {
      const k = `${r.label}|${r.sublabel}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 8);
  cache.set(key, results);
  return results;
}
