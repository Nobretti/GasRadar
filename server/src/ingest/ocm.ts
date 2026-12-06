// EV charging stations in Portugal from Open Charge Map (CC BY 4.0 — attribute in the app).
import type { ConnectorCode, CurrentType, EvConnector } from '@gasradar/shared';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { isValidPtCoord } from './dgeg.js';
import { fetchJson } from './http.js';

export interface OcmConnection {
  ConnectionTypeID?: number | null;
  CurrentTypeID?: number | null; // 10 AC single-phase, 20 AC three-phase, 30 DC
  PowerKW?: number | null;
  Amps?: number | null;
  Voltage?: number | null;
  Quantity?: number | null;
  StatusTypeID?: number | null;
}

export interface OcmPoi {
  ID: number;
  OperatorID?: number | null;
  UsageTypeID?: number | null;
  UsageCost?: string | null;
  StatusTypeID?: number | null;
  AddressInfo?: {
    Title?: string | null;
    AddressLine1?: string | null;
    Town?: string | null;
    Postcode?: string | null;
    Latitude?: number | null;
    Longitude?: number | null;
  } | null;
  Connections?: OcmConnection[] | null;
}

interface RefItem {
  ID: number;
  Title: string;
  IsOperational?: boolean | null;
}

export interface OcmReference {
  operators: Map<number, string>;
  connectionTypes: Map<number, string>;
  usageTypes: Map<number, string>;
  /** Status IDs that OCM marks as not operational (planned, removed, faulty, …). */
  notOperational: Set<number>;
}

export interface MappedStation {
  ocmId: number;
  name: string;
  operator: string | null;
  address: string | null;
  locality: string | null;
  postalCode: string | null;
  usageCost: string | null;
  lat: number;
  lng: number;
  connectors: EvConnector[];
}

const BY_ID: Record<number, ConnectorCode> = {
  25: 'type2', // Type 2 (socket only)
  1036: 'type2', // Type 2 (tethered connector)
  33: 'ccs2', // CCS (Type 2)
  2: 'chademo',
  8: 'tesla', // Tesla (Roadster)
  27: 'tesla', // Tesla Supercharger
  30: 'tesla', // Tesla (Model S/X)
  28: 'schuko', // CEE 7/4 – Schuko – Type F
};

export function connectorCode(typeId: number | null | undefined, title?: string): ConnectorCode {
  if (typeId != null && BY_ID[typeId]) return BY_ID[typeId];
  const t = title ?? '';
  if (/ccs|combo/i.test(t)) return 'ccs2';
  if (/chademo/i.test(t)) return 'chademo';
  if (/tesla/i.test(t)) return 'tesla';
  if (/type 2|mennekes/i.test(t)) return 'type2';
  if (/schuko|cee 7/i.test(t)) return 'schuko';
  return 'other';
}

function currentOf(c: OcmConnection, code: ConnectorCode): CurrentType {
  if (c.CurrentTypeID === 30) return 'DC';
  if (c.CurrentTypeID === 10 || c.CurrentTypeID === 20) return 'AC';
  return code === 'ccs2' || code === 'chademo' ? 'DC' : 'AC';
}

function powerOf(c: OcmConnection): number | null {
  if (c.PowerKW != null && c.PowerKW > 0) return Math.round(c.PowerKW * 10) / 10;
  if (c.Amps && c.Voltage) {
    const threePhase = c.CurrentTypeID === 20 || c.Voltage >= 380;
    const kw = (c.Amps * c.Voltage * (threePhase ? Math.sqrt(3) : 1)) / 1000;
    return Math.round(kw * 10) / 10;
  }
  return null;
}

/** Map one OCM POI to our station shape, or null when it should be skipped. */
export function mapOcmPoi(p: OcmPoi, ref: OcmReference): MappedStation | null {
  const a = p.AddressInfo ?? {};
  const lat = a.Latitude ?? null;
  const lng = a.Longitude ?? null;
  if (!isValidPtCoord(lat, lng)) return null;
  if (p.StatusTypeID != null && ref.notOperational.has(p.StatusTypeID)) return null;
  const usage = p.UsageTypeID != null ? ref.usageTypes.get(p.UsageTypeID) : undefined;
  if (usage && /private/i.test(usage)) return null;

  const connectors: EvConnector[] = (p.Connections ?? [])
    .filter((c) => c.StatusTypeID == null || !ref.notOperational.has(c.StatusTypeID))
    .map((c) => {
      const code = connectorCode(c.ConnectionTypeID, c.ConnectionTypeID != null ? ref.connectionTypes.get(c.ConnectionTypeID) : undefined);
      return { connector: code, current: currentOf(c, code), power_kw: powerOf(c), quantity: Math.max(1, c.Quantity ?? 1) };
    })
    .sort((x, y) => (y.power_kw ?? -1) - (x.power_kw ?? -1));

  const operator = p.OperatorID != null ? ref.operators.get(p.OperatorID) ?? null : null;
  return {
    ocmId: p.ID,
    name: a.Title?.trim() || operator || 'Posto de carregamento',
    // OCM uses "(Unknown Operator)" and similar placeholders.
    operator: operator && !/unknown/i.test(operator) ? operator : null,
    address: a.AddressLine1?.trim() || null,
    locality: a.Town?.trim() || null,
    postalCode: a.Postcode?.trim() || null,
    usageCost: p.UsageCost?.trim() || null,
    lat: lat!,
    lng: lng!,
    connectors,
  };
}

function headers() {
  return { 'X-API-Key': config.ocmApiKey };
}

export async function fetchOcmReference(): Promise<OcmReference> {
  const r = await fetchJson<{
    Operators: RefItem[];
    ConnectionTypes: RefItem[];
    UsageTypes: RefItem[];
    StatusTypes: RefItem[];
  }>(`${config.ocmUrl}/referencedata/?countrycode=PT`, { headers: headers() });
  const map = (items: RefItem[]) => new Map(items.map((i) => [i.ID, i.Title]));
  return {
    operators: map(r.Operators),
    connectionTypes: map(r.ConnectionTypes),
    usageTypes: map(r.UsageTypes),
    notOperational: new Set(r.StatusTypes.filter((s) => s.IsOperational === false).map((s) => s.ID)),
  };
}

export async function fetchOcmPois(): Promise<OcmPoi[]> {
  const qs = new URLSearchParams({ countrycode: 'PT', maxresults: '20000', compact: 'true', verbose: 'false' });
  const pois = await fetchJson<OcmPoi[]>(`${config.ocmUrl}/poi/?${qs}`, { headers: headers() }, { timeoutMs: 180_000, retries: 2 });
  if (pois.length < 500) throw new Error(`suspiciously few EV stations (${pois.length}) from Open Charge Map`);
  return pois;
}

export async function ingestOcm(): Promise<{ fetched: number; stored: number; skipped: number; removed: number } | { skipped: 'no_api_key' }> {
  if (!config.ocmApiKey) {
    console.warn('[ocm] OCM_API_KEY not set: EV stations not ingested');
    return { skipped: 'no_api_key' };
  }
  const [ref, pois] = await Promise.all([fetchOcmReference(), fetchOcmPois()]);
  let stored = 0;
  let skipped = 0;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: started } = await client.query<{ t: Date }>('SELECT now() AS t');
    for (const poi of pois) {
      const s = mapOcmPoi(poi, ref);
      if (!s) {
        skipped++;
        continue;
      }
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO ev_stations (ocm_id, name, operator, address, locality, postal_code, usage_cost, geom, last_seen_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, ST_SetSRID(ST_MakePoint($8,$9),4326)::geography, now(), now())
         ON CONFLICT (ocm_id) DO UPDATE SET
           name=EXCLUDED.name, operator=EXCLUDED.operator, address=EXCLUDED.address, locality=EXCLUDED.locality,
           postal_code=EXCLUDED.postal_code, usage_cost=EXCLUDED.usage_cost, geom=EXCLUDED.geom,
           last_seen_at=now(), updated_at=now()
         RETURNING id`,
        [s.ocmId, s.name, s.operator, s.address, s.locality, s.postalCode, s.usageCost, s.lng, s.lat],
      );
      const id = rows[0].id;
      await client.query('DELETE FROM ev_connectors WHERE ev_station_id = $1', [id]);
      for (const c of s.connectors) {
        await client.query(
          'INSERT INTO ev_connectors (ev_station_id, connector, current, power_kw, quantity) VALUES ($1,$2,$3,$4,$5)',
          [id, c.connector, c.current, c.power_kw, c.quantity],
        );
      }
      stored++;
    }
    // Stations OCM no longer lists (or now skips) are removed.
    const del = await client.query('DELETE FROM ev_stations WHERE last_seen_at < $1', [started[0].t]);
    await client.query('COMMIT');
    console.log(`[ocm] ${pois.length} fetched, ${stored} stored, ${skipped} skipped, ${del.rowCount} removed`);
    return { fetched: pois.length, stored, skipped, removed: del.rowCount ?? 0 };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
