// Merge OSM stations into `stations`:
//  - link each OSM station to the nearest DGEG station (same brand within 150 m, or any brand within 60 m)
//  - unmatched OSM stations become OSM-only stations (shown with "price unavailable")
import { pool } from '../db/pool.js';

export async function mergeOsm(): Promise<{ matched: number; osmOnly: number }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TEMP TABLE osm_match ON COMMIT DROP AS
      SELECT DISTINCT ON (osm_id) osm_id, station_id FROM (
        SELECT o.osm_id, s.id AS station_id,
               ST_Distance(o.geom, s.geom) AS d,
               (o.brand = s.brand AND o.brand <> 'OUTRAS') AS same_brand
        FROM osm_stations o
        JOIN stations s ON s.dgeg_id IS NOT NULL AND ST_DWithin(o.geom, s.geom, 150)
      ) c
      WHERE same_brand OR d <= 60
      ORDER BY osm_id, same_brand DESC, d`);
    // One OSM feature per DGEG station (stations.osm_id is unique): keep one deterministically.
    await client.query(`
      DELETE FROM osm_match m USING osm_match m2
      WHERE m.station_id = m2.station_id AND m.osm_id > m2.osm_id`);

    // Remove OSM-only stations that are gone from OSM or now matched to a DGEG station.
    await client.query(`
      DELETE FROM stations s WHERE s.dgeg_id IS NULL AND (
        NOT EXISTS (SELECT 1 FROM osm_stations o WHERE o.osm_id = s.osm_id)
        OR EXISTS (SELECT 1 FROM osm_match m WHERE m.osm_id = s.osm_id))`);
    await client.query('UPDATE stations SET osm_id = NULL WHERE dgeg_id IS NOT NULL AND osm_id IS NOT NULL');
    const matched = await client.query(
      'UPDATE stations s SET osm_id = m.osm_id FROM osm_match m WHERE s.id = m.station_id',
    );

    // Unmatched OSM stations: skip ones near ANY DGEG station (likely the same site, mis-tagged).
    const inserted = await client.query(`
      INSERT INTO stations (osm_id, name, brand, brand_raw, address, geom, last_seen_at, updated_at)
      SELECT o.osm_id, COALESCE(o.name, o.brand_raw, 'Posto'), o.brand, o.brand_raw, o.address, o.geom, now(), now()
      FROM osm_stations o
      WHERE NOT EXISTS (SELECT 1 FROM osm_match m WHERE m.osm_id = o.osm_id)
        AND NOT EXISTS (SELECT 1 FROM stations s WHERE s.dgeg_id IS NOT NULL AND ST_DWithin(o.geom, s.geom, 150))
      ON CONFLICT (osm_id) DO UPDATE SET
        name=EXCLUDED.name, brand=EXCLUDED.brand, brand_raw=EXCLUDED.brand_raw,
        address=EXCLUDED.address, geom=EXCLUDED.geom, last_seen_at=now(), updated_at=now()`);
    await client.query('COMMIT');
    const res = { matched: matched.rowCount ?? 0, osmOnly: inserted.rowCount ?? 0 };
    console.log(`[merge] ${res.matched} OSM features linked to DGEG stations, ${res.osmOnly} OSM-only stations`);
    return res;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
