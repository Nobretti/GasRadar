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
  fuels: Record<string, { fetched: number; priced: number; badCoords: number }>;
  stations: number;
  removedStale: number;
}

export async function ingestDgeg(): Promise<DgegIngestStats> {
  const { rows: fuels } = await pool.query<{ code: string; dgeg_id: number }>(
    'SELECT code, dgeg_id FROM fuel_types ORDER BY sort',
  );
  const stats: DgegIngestStats = { fuels: {}, stations: 0, removedStale: 0 };
  const seenStations = new Set<number>();

  for (const fuel of fuels) {
    const rows = await fetchStationsForFuel(fuel.dgeg_id);
    const fs = { fetched: rows.length, priced: 0, badCoords: 0 };
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const seenIds: number[] = [];
      for (const r of rows) {
        if (!isValidPtCoord(r.Latitude, r.Longitude)) {
          fs.badCoords++;
          continue;
        }
        const price = parsePrice(r.Preco);
        const { rows: up } = await client.query<{ id: number }>(
          `INSERT INTO stations (dgeg_id, name, brand, brand_raw, station_type, address, locality,
                                 postal_code, municipality, district, geom, last_seen_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, ST_SetSRID(ST_MakePoint($11,$12),4326)::geography, now(), now())
           ON CONFLICT (dgeg_id) DO UPDATE SET
             name=EXCLUDED.name, brand=EXCLUDED.brand, brand_raw=EXCLUDED.brand_raw,
             station_type=EXCLUDED.station_type, address=EXCLUDED.address, locality=EXCLUDED.locality,
             postal_code=EXCLUDED.postal_code, municipality=EXCLUDED.municipality, district=EXCLUDED.district,
             geom=EXCLUDED.geom, last_seen_at=now(), updated_at=now()
           RETURNING id`,
          [
            r.Id,
            r.Nome?.trim() || r.Marca || 'Posto',
            canonicalBrand(r.Marca, r.Nome),
            r.Marca,
            r.TipoPosto,
            r.Morada?.trim() || null,
            r.Localidade,
            r.CodPostal,
            r.Municipio,
            r.Distrito,
            r.Longitude,
            r.Latitude,
          ],
        );
        const stationId = up[0].id;
        seenStations.add(stationId);
        if (price == null) continue;
        seenIds.push(stationId);
        fs.priced++;
        await client.query(
          `INSERT INTO prices (station_id, fuel_code, price, reported_at)
           VALUES ($1, $2, $3, ($4::timestamp AT TIME ZONE 'Europe/Lisbon'))
           ON CONFLICT (station_id, fuel_code) DO UPDATE SET price=EXCLUDED.price, reported_at=EXCLUDED.reported_at`,
          [stationId, fuel.code, price, r.DataAtualizacao],
        );
      }
      // A station no longer listed for this fuel no longer sells it (or stopped reporting).
      // Only prune when the fetch looks complete, to avoid wiping data on a partial response.
      if (rows.length > 0 && rows.length >= (rows[0]?.Quantidade ?? 0)) {
        await client.query(
          'DELETE FROM prices WHERE fuel_code = $1 AND NOT (station_id = ANY($2::int[]))',
          [fuel.code, seenIds],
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
    console.log(`[dgeg] ${fuel.code}: ${fs.fetched} fetched, ${fs.priced} priced, ${fs.badCoords} bad coords`);
    await sleep(1000);
  }

  stats.stations = seenStations.size;
  const del = await pool.query(
    "DELETE FROM stations WHERE dgeg_id IS NOT NULL AND last_seen_at < now() - interval '14 days'",
  );
  stats.removedStale = del.rowCount ?? 0;
  return stats;
}
