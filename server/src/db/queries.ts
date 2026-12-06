import type {
  CheapestResponse,
  ConnectorCode,
  EvLiveStatus,
  EvNearbyResponse,
  EvStationResult,
  FuelCode,
  FuelPrice,
  StationDetail,
  StationResult,
} from '@gasradar/shared';
import { pool } from './pool.js';
import { brandLabel } from '../ingest/brands.js';

export interface CheapestParams {
  lat: number;
  lng: number;
  fuels: FuelCode[];
  radiusKm: number;
  brands: string[] | null;
  limit: number;
  includeUnpriced: boolean;
}

type Row = Omit<StationResult, 'brand_label' | 'fuel' | 'reported_at' | 'prices'> & {
  brand_raw: string | null;
  prices: { fuel: FuelCode; price: string | number; reported_at: string }[] | null;
};

export function toResult(r: Row): StationResult {
  const { brand_raw, prices: raw, ...rest } = r;
  const prices: FuelPrice[] = (raw ?? [])
    .map((p) => ({ fuel: p.fuel, price: Number(p.price), reported_at: new Date(p.reported_at).toISOString() }))
    .sort((a, b) => a.price - b.price);
  const best = prices[0];
  return {
    ...rest,
    brand_label: brand_raw?.trim() || brandLabel(r.brand),
    distance_m: Math.round(r.distance_m),
    price: best?.price ?? null,
    fuel: best?.fuel ?? null,
    reported_at: best?.reported_at ?? null,
    prices,
  };
}

export async function queryCheapest(p: CheapestParams): Promise<StationResult[]> {
  const { rows } = await pool.query<Row>(
    `WITH pt AS (SELECT ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography AS g)
     SELECT s.id, s.name, s.brand, s.brand_raw, s.address, s.locality, s.municipality,
            ST_Y(s.geom::geometry) AS lat, ST_X(s.geom::geometry) AS lng,
            ST_Distance(s.geom, pt.g) AS distance_m,
            sp.price, sp.prices
     FROM stations s
     CROSS JOIN pt
     -- Prices of the requested fuels; a station ranks by its cheapest one.
     CROSS JOIN LATERAL (
       SELECT min(p.price) AS price,
              json_agg(json_build_object('fuel', p.fuel_code, 'price', p.price, 'reported_at', p.reported_at)) AS prices
       FROM prices p
       WHERE p.station_id = s.id AND p.fuel_code = ANY($3::text[])
     ) sp
     WHERE ST_DWithin(s.geom, pt.g, $4)
       AND ($5::text[] IS NULL OR s.brand = ANY($5))
       AND (sp.price IS NOT NULL OR ($7 AND s.dgeg_id IS NULL))
     ORDER BY sp.price ASC NULLS LAST, distance_m ASC
     LIMIT $6`,
    [p.lat, p.lng, p.fuels, p.radiusKm * 1000, p.brands, p.limit, p.includeUnpriced],
  );
  return rows.map(toResult);
}

export const RADIUS_STEPS_KM = [5, 10, 20, 50];

/**
 * Query within `radiusKm`; while `hasResult` is false, widen through RADIUS_STEPS_KM
 * (or until the steps run out).
 */
export async function widenSearch<T>(
  radiusKm: number,
  query: (radiusKm: number) => Promise<T[]>,
  hasResult: (rows: T[]) => boolean,
): Promise<{ radius_km: number; widened: boolean; rows: T[] }> {
  const radii = [radiusKm, ...RADIUS_STEPS_KM.filter((r) => r > radiusKm)];
  let rows: T[] = [];
  let used = radiusKm;
  for (const r of radii) {
    used = r;
    rows = await query(r);
    if (hasResult(rows)) break;
  }
  return { radius_km: used, widened: used !== radiusKm, rows };
}

/** Cheapest stations, widening the radius until a priced station is found. */
export async function findCheapest(
  p: CheapestParams,
  query: (p: CheapestParams) => Promise<StationResult[]> = queryCheapest,
): Promise<Omit<CheapestResponse, 'fuels'>> {
  const r = await widenSearch(p.radiusKm, (radiusKm) => query({ ...p, radiusKm }), (s) => s.some((x) => x.price != null));
  return { radius_km: r.radius_km, widened: r.widened, stations: r.rows };
}

// ---- Electric mode ----

export interface ChargerParams {
  lat: number;
  lng: number;
  radiusKm: number;
  connectors: ConnectorCode[] | null; // null = any
  minKw: number; // 0 = any
  limit: number;
}

type EvRow = Omit<EvStationResult, 'connectors' | 'max_power_kw' | 'live'> & {
  max_power_kw: string | number | null;
  connectors: { connector: ConnectorCode; current: 'AC' | 'DC'; power_kw: string | number | null; quantity: number }[] | null;
  live: (Omit<EvLiveStatus, 'observed_at'> & { observed_at: string }) | null;
};

export function toEvResult(r: EvRow): EvStationResult {
  return {
    ...r,
    distance_m: Math.round(r.distance_m),
    max_power_kw: r.max_power_kw == null ? null : Number(r.max_power_kw),
    connectors: (r.connectors ?? []).map((c) => ({ ...c, power_kw: c.power_kw == null ? null : Number(c.power_kw) })),
    live: r.live ? { ...r.live, observed_at: new Date(r.live.observed_at).toISOString() } : null,
  };
}

/** Live status older than this is treated as unknown. */
const LIVE_STATUS_MAX_AGE = '15 minutes';

const EV_SELECT = `
  SELECT e.id, e.name, e.operator, e.address, e.locality, e.usage_cost,
         ST_Y(e.geom::geometry) AS lat, ST_X(e.geom::geometry) AS lng,
         c.max_power_kw, c.connectors,
         CASE WHEN st.observed_at > now() - interval '${LIVE_STATUS_MAX_AGE}' THEN
           json_build_object('available', st.available, 'occupied', st.occupied, 'out_of_service', st.out_of_service,
                             'total', st.total, 'source', st.source, 'observed_at', st.observed_at)
         END AS live`;

const EV_JOINS = `
  CROSS JOIN LATERAL (
    SELECT max(x.power_kw) AS max_power_kw,
           json_agg(json_build_object('connector', x.connector, 'current', x.current, 'power_kw', x.power_kw, 'quantity', x.quantity)
                    ORDER BY x.power_kw DESC NULLS LAST) AS connectors
    FROM ev_connectors x WHERE x.ev_station_id = e.id
  ) c
  LEFT JOIN ev_status st ON st.ev_station_id = e.id`;

export async function queryNearbyChargers(p: ChargerParams): Promise<EvStationResult[]> {
  const { rows } = await pool.query<EvRow>(
    `WITH pt AS (SELECT ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography AS g)
     ${EV_SELECT}, ST_Distance(e.geom, pt.g) AS distance_m
     FROM ev_stations e
     CROSS JOIN pt
     ${EV_JOINS}
     WHERE ST_DWithin(e.geom, pt.g, $3)
       -- With filters, keep stations that have a connector matching both of them.
       AND (($4::text[] IS NULL AND $5::numeric <= 0) OR EXISTS (
         SELECT 1 FROM ev_connectors x
         WHERE x.ev_station_id = e.id
           AND ($4::text[] IS NULL OR x.connector = ANY($4))
           AND ($5::numeric <= 0 OR x.power_kw >= $5)))
     ORDER BY distance_m ASC
     LIMIT $6`,
    [p.lat, p.lng, p.radiusKm * 1000, p.connectors, p.minKw, p.limit],
  );
  return rows.map(toEvResult);
}

/** Nearby chargers, widening the radius until at least one is found. */
export async function findNearbyChargers(
  p: ChargerParams,
  query: (p: ChargerParams) => Promise<EvStationResult[]> = queryNearbyChargers,
): Promise<EvNearbyResponse> {
  const r = await widenSearch(p.radiusKm, (radiusKm) => query({ ...p, radiusKm }), (s) => s.length > 0);
  return { radius_km: r.radius_km, widened: r.widened, stations: r.rows };
}

export async function getChargerStation(id: number): Promise<EvStationResult | null> {
  const { rows } = await pool.query<EvRow>(
    `${EV_SELECT}, 0 AS distance_m
     FROM ev_stations e
     ${EV_JOINS}
     WHERE e.id = $1`,
    [id],
  );
  return rows[0] ? toEvResult(rows[0]) : null;
}

export async function getStation(id: number): Promise<StationDetail | null> {
  const { rows } = await pool.query(
    `SELECT s.id, s.name, s.brand, s.brand_raw, s.address, s.locality, s.postal_code, s.municipality, s.district,
            ST_Y(s.geom::geometry) AS lat, ST_X(s.geom::geometry) AS lng,
            COALESCE(json_agg(json_build_object('fuel', p.fuel_code, 'price', p.price, 'reported_at', p.reported_at)
                     ORDER BY f.sort) FILTER (WHERE p.fuel_code IS NOT NULL), '[]') AS prices
     FROM stations s
     LEFT JOIN prices p ON p.station_id = s.id
     LEFT JOIN fuel_types f ON f.code = p.fuel_code
     WHERE s.id = $1
     GROUP BY s.id`,
    [id],
  );
  if (!rows[0]) return null;
  const { brand_raw, ...r } = rows[0];
  return { ...r, brand_label: brand_raw?.trim() || brandLabel(r.brand), prices: r.prices.map((x: any) => ({ ...x, price: Number(x.price) })) };
}

export async function getMeta() {
  const [fuels, brands, last, evLast] = await Promise.all([
    pool.query('SELECT code, label_pt, label_en FROM fuel_types ORDER BY sort'),
    pool.query<{ code: string; station_count: number }>(
      'SELECT brand AS code, count(*)::int AS station_count FROM stations GROUP BY brand ORDER BY count(*) DESC',
    ),
    // Fuel data only: EV-only runs must not move the fuel price timestamp.
    pool.query<{ t: Date | null }>("SELECT max(finished_at) AS t FROM ingest_runs WHERE ok AND source <> 'ev'"),
    pool.query<{ t: Date | null }>('SELECT max(last_seen_at) AS t FROM ev_stations'),
  ]);
  // Keep "Outras" last
  const b = brands.rows
    .map((r) => ({ ...r, label: brandLabel(r.code) }))
    .sort((a, z) => Number(a.code === 'OUTRAS') - Number(z.code === 'OUTRAS'));
  return {
    fuels: fuels.rows,
    brands: b,
    last_ingest_at: last.rows[0]?.t?.toISOString() ?? null,
    ev_last_ingest_at: evLast.rows[0]?.t?.toISOString() ?? null,
  };
}
