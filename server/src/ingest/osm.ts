// OpenStreetMap fuel stations in Portugal via Overpass.
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { canonicalBrand } from './brands.js';
import { fetchJson } from './http.js';
import { isValidPtCoord } from './dgeg.js';

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const QUERY = `
[out:json][timeout:180];
area["ISO3166-1"="PT"][admin_level=2]->.pt;
(
  node["amenity"="fuel"](area.pt);
  way["amenity"="fuel"](area.pt);
);
out center tags;
`;

export async function fetchOsmStations(): Promise<OverpassElement[]> {
  let lastErr: unknown;
  for (const url of config.overpassUrls) {
    try {
      const res = await fetchJson<{ elements: OverpassElement[] }>(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: QUERY }).toString(),
        },
        { timeoutMs: 240_000, retries: 2 },
      );
      if (res.elements.length < 1000) throw new Error(`suspiciously few elements (${res.elements.length}) from ${url}`);
      return res.elements;
    } catch (e) {
      console.warn(`[osm] ${url} failed: ${e}`);
      lastErr = e;
    }
  }
  throw lastErr;
}

function osmAddress(t: Record<string, string>): string | null {
  const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
  return street || null;
}

export async function ingestOsm(): Promise<{ fetched: number; stored: number; skipped: number }> {
  const elements = await fetchOsmStations();
  let stored = 0;
  let skipped = 0;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('TRUNCATE osm_stations');
    for (const el of elements) {
      const lat = el.lat ?? el.center?.lat ?? null;
      const lng = el.lon ?? el.center?.lon ?? null;
      const t = el.tags ?? {};
      // Skip private / disused / boat-only stations
      if (!isValidPtCoord(lat, lng) || t.access === 'private' || t['disused:amenity'] || t.boat === 'only') {
        skipped++;
        continue;
      }
      const rawBrand = t.brand ?? t.operator ?? null;
      await client.query(
        `INSERT INTO osm_stations (osm_id, name, brand, brand_raw, address, geom)
         VALUES ($1,$2,$3,$4,$5, ST_SetSRID(ST_MakePoint($6,$7),4326)::geography)`,
        [
          `${el.type}/${el.id}`,
          t.name ?? t.brand ?? null,
          canonicalBrand(t.brand, t.operator, t.name),
          rawBrand,
          osmAddress(t),
          lng,
          lat,
        ],
      );
      stored++;
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  console.log(`[osm] ${elements.length} fetched, ${stored} stored, ${skipped} skipped`);
  return { fetched: elements.length, stored, skipped };
}
