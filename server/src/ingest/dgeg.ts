// Adapter for the DGEG "Preços dos Combustíveis Online" portal.
// All endpoint knowledge lives in this file.
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { canonicalBrand } from './brands.js';
import { fetchJson, sleep } from './http.js';

interface DgegResponse<T> {
  status: boolean;
  mensagem: string;
  resultado: T;
}

export interface DgegStation {
  Id: number;
  Nome: string;
  TipoPosto: string | null;
  Municipio: string | null;
  Preco: string; // "1,795 €"
  Marca: string | null;
  Combustivel: string;
  DataAtualizacao: string; // "2026-12-01 15:30" (Europe/Lisbon)
  Distrito: string | null;
  Morada: string | null;
  Localidade: string | null;
  CodPostal: string | null;
  Latitude: number | null;
  Longitude: number | null;
  Quantidade: number; // total results for the query
}

const PAGE_SIZE = 1000;

export function parsePrice(s: string): number | null {
  const m = s?.replace(/\s/g, '').match(/(\d+)[,.](\d+)/);
  if (!m) return null;
  const v = Number(`${m[1]}.${m[2]}`);
  return v > 0 && v < 10 ? v : null;
}

/** Portugal incl. Madeira and Azores. */
export function isValidPtCoord(lat: number | null, lng: number | null): boolean {
  if (lat == null || lng == null) return false;
  const mainland = lat > 36.8 && lat < 42.2 && lng > -9.6 && lng < -6.1;
  const madeira = lat > 32.3 && lat < 33.2 && lng > -17.4 && lng < -16.2;
  const azores = lat > 36.8 && lat < 39.8 && lng > -31.4 && lng < -24.9;
  return mainland || madeira || azores;
}

export async function fetchStationsForFuel(dgegFuelId: number): Promise<DgegStation[]> {
  const all: DgegStation[] = [];
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams({
      idsTiposComb: String(dgegFuelId),
      idMarca: '',
      idTipoPosto: '',
      idDistrito: '',
      descritivoPosto: '',
      idsMunicipios: '',
      qtdPorPagina: String(PAGE_SIZE),
      pagina: String(page),
    });
    const res = await fetchJson<DgegResponse<DgegStation[]>>(`${config.dgegBaseUrl}/PesquisarPostos?${qs}`);
    if (!res.status) throw new Error(`DGEG error: ${res.mensagem}`);
    all.push(...res.resultado);
    const total = res.resultado[0]?.Quantidade ?? 0;
    if (res.resultado.length < PAGE_SIZE || all.length >= total) break;
    await sleep(500);
  }
  return all;
}

export interface DgegIngestStats {
  fuels: Record<string, { fetched: number; priced: number; badCoords: number; changed: number }>;
  stations: number;
  /** DGEG stations seen for the first time: the OSM merge has to re-link them. */
  newStations: number;
  removedStale: number;
}

/**
 * One row per station: DGEG has been seen listing a station twice for one fuel, and a duplicate
 * key in one INSERT ... ON CONFLICT statement is an error. Keeps the most recent report.
 */
export function dedupeStations(rows: DgegStation[]): DgegStation[] {
  const byId = new Map<number, DgegStation>();
  for (const r of rows) {
    const prev = byId.get(r.Id);
    if (!prev || (r.DataAtualizacao ?? '') > (prev.DataAtualizacao ?? '')) byId.set(r.Id, r);
  }
  return [...byId.values()];
}

/** A station's details are rewritten when they change, and `last_seen_at` at most this often. */
const SEEN_REFRESH = '6 hours';

/**
 * Runs every 30 minutes, so it writes only what changed: a station when its details change (or
 * to refresh `last_seen_at` now and then), a price when its value or report time changes. Each
 * fuel is two set-based statements instead of thousands of single-row ones.
 */
export async function ingestDgeg(): Promise<DgegIngestStats> {
  const { rows: fuels } = await pool.query<{ code: string; dgeg_id: number }>(
    'SELECT code, dgeg_id FROM fuel_types ORDER BY sort',
  );
  const stats: DgegIngestStats = { fuels: {}, stations: 0, newStations: 0, removedStale: 0 };
  const seenStations = new Set<number>();

  for (const fuel of fuels) {
    const fetched = await fetchStationsForFuel(fuel.dgeg_id);
    const fs = { fetched: fetched.length, priced: 0, badCoords: 0, changed: 0 };
    const rows = dedupeStations(fetched).filter((r) => {
      const ok = isValidPtCoord(r.Latitude, r.Longitude);
      if (!ok) fs.badCoords++;
      return ok;
    });
    const col = <T>(f: (r: DgegStation) => T) => rows.map(f);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: up } = await client.query<{ id: number; dgeg_id: number; inserted: boolean }>(
        `INSERT INTO stations (dgeg_id, name, brand, brand_raw, station_type, address, locality,
                               postal_code, municipality, district, geom, last_seen_at, updated_at)
         SELECT t.dgeg_id, t.name, t.brand, t.brand_raw, t.station_type, t.address, t.locality,
                t.postal_code, t.municipality, t.district,
                ST_SetSRID(ST_MakePoint(t.lng, t.lat), 4326)::geography, now(), now()
         FROM unnest($1::int[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
                     $8::text[], $9::text[], $10::text[], $11::float8[], $12::float8[])
              AS t(dgeg_id, name, brand, brand_raw, station_type, address, locality,
                   postal_code, municipality, district, lng, lat)
         ON CONFLICT (dgeg_id) DO UPDATE SET
           name=EXCLUDED.name, brand=EXCLUDED.brand, brand_raw=EXCLUDED.brand_raw,
           station_type=EXCLUDED.station_type, address=EXCLUDED.address, locality=EXCLUDED.locality,
           postal_code=EXCLUDED.postal_code, municipality=EXCLUDED.municipality, district=EXCLUDED.district,
           geom=EXCLUDED.geom, last_seen_at=now(),
           updated_at=CASE WHEN (stations.name, stations.brand, stations.brand_raw, stations.station_type,
                                 stations.address, stations.locality, stations.postal_code,
                                 stations.municipality, stations.district, stations.geom::text)
                                IS DISTINCT FROM
                                (EXCLUDED.name, EXCLUDED.brand, EXCLUDED.brand_raw, EXCLUDED.station_type,
                                 EXCLUDED.address, EXCLUDED.locality, EXCLUDED.postal_code,
                                 EXCLUDED.municipality, EXCLUDED.district, EXCLUDED.geom::text)
                           THEN now() ELSE stations.updated_at END
         WHERE (stations.name, stations.brand, stations.brand_raw, stations.station_type,
                stations.address, stations.locality, stations.postal_code,
                stations.municipality, stations.district, stations.geom::text)
               IS DISTINCT FROM
               (EXCLUDED.name, EXCLUDED.brand, EXCLUDED.brand_raw, EXCLUDED.station_type,
                EXCLUDED.address, EXCLUDED.locality, EXCLUDED.postal_code,
                EXCLUDED.municipality, EXCLUDED.district, EXCLUDED.geom::text)
            OR stations.last_seen_at < now() - interval '${SEEN_REFRESH}'
         RETURNING id, dgeg_id, (xmax = 0) AS inserted`,
        [
          col((r) => r.Id),
          col((r) => r.Nome?.trim() || r.Marca || 'Posto'),
          col((r) => canonicalBrand(r.Marca, r.Nome)),
          col((r) => r.Marca),
          col((r) => r.TipoPosto),
          col((r) => r.Morada?.trim() || null),
          col((r) => r.Localidade),
          col((r) => r.CodPostal),
          col((r) => r.Municipio),
          col((r) => r.Distrito),
          col((r) => r.Longitude),
          col((r) => r.Latitude),
        ],
      );
      stats.newStations += up.filter((r) => r.inserted).length;

      // Unchanged stations return no row above: look every id up once.
      const { rows: ids } = await client.query<{ id: number }>(
        'SELECT id FROM stations WHERE dgeg_id = ANY($1::int[])',
        [col((r) => r.Id)],
      );
      for (const r of ids) seenStations.add(r.id);

      const priced = rows
        .map((r) => ({ r, price: parsePrice(r.Preco) }))
        .filter((x): x is { r: DgegStation; price: number } => x.price != null);
      fs.priced = priced.length;
      const changed = await client.query(
        `INSERT INTO prices (station_id, fuel_code, price, reported_at)
         SELECT s.id, $1, t.price, (t.reported_at::timestamp AT TIME ZONE 'Europe/Lisbon')
         FROM unnest($2::int[], $3::numeric[], $4::text[]) AS t(dgeg_id, price, reported_at)
         JOIN stations s ON s.dgeg_id = t.dgeg_id
         ON CONFLICT (station_id, fuel_code) DO UPDATE SET price=EXCLUDED.price, reported_at=EXCLUDED.reported_at
         WHERE (prices.price, prices.reported_at) IS DISTINCT FROM (EXCLUDED.price, EXCLUDED.reported_at)`,
        [fuel.code, priced.map((x) => x.r.Id), priced.map((x) => x.price), priced.map((x) => x.r.DataAtualizacao)],
      );
      fs.changed = changed.rowCount ?? 0;

      // A station no longer listed for this fuel no longer sells it (or stopped reporting).
      // Only prune when the fetch looks complete, to avoid wiping data on a partial response.
      if (fetched.length > 0 && fetched.length >= (fetched[0]?.Quantidade ?? 0)) {
        await client.query(
          `DELETE FROM prices p WHERE p.fuel_code = $1
             AND NOT EXISTS (SELECT 1 FROM stations s WHERE s.id = p.station_id AND s.dgeg_id = ANY($2::int[]))`,
          [fuel.code, priced.map((x) => x.r.Id)],
        );
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    stats.fuels[fuel.code] = fs;
    console.log(
      `[dgeg] ${fuel.code}: ${fs.fetched} fetched, ${fs.priced} priced, ${fs.changed} changed, ${fs.badCoords} bad coords`,
    );
    await sleep(1000);
  }

  stats.stations = seenStations.size;
  const del = await pool.query(
    "DELETE FROM stations WHERE dgeg_id IS NOT NULL AND last_seen_at < now() - interval '14 days'",
  );
  stats.removedStale = del.rowCount ?? 0;
  return stats;
}
