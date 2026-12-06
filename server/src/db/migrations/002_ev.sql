-- Electric mode: EV charging stations (Open Charge Map) and a slot for live connector status.

CREATE TABLE ev_stations (
  id            serial PRIMARY KEY,
  ocm_id        int UNIQUE NOT NULL,
  name          text NOT NULL,
  operator      text,
  address       text,
  locality      text,
  postal_code   text,
  usage_cost    text,                   -- free text from OCM, e.g. "0,35 €/kWh"
  geom          geography(Point, 4326) NOT NULL,
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ev_stations_geom_idx ON ev_stations USING gist (geom);

CREATE TABLE ev_connectors (
  ev_station_id  int NOT NULL REFERENCES ev_stations(id) ON DELETE CASCADE,
  connector      text NOT NULL,         -- type2 | ccs2 | chademo | tesla | schuko | other
  current        text NOT NULL CHECK (current IN ('AC', 'DC')),
  power_kw       numeric(6,1),          -- null = unknown
  quantity       int NOT NULL DEFAULT 1
);
CREATE INDEX ev_connectors_station_idx ON ev_connectors (ev_station_id);

-- Live status, written by an EvStatusProvider (none ships yet). Rows older than
-- 15 minutes are ignored when querying.
CREATE TABLE ev_status (
  ev_station_id   int PRIMARY KEY REFERENCES ev_stations(id) ON DELETE CASCADE,
  available       int NOT NULL,
  occupied        int NOT NULL,
  out_of_service  int NOT NULL,
  total           int NOT NULL,
  source          text NOT NULL,
  observed_at     timestamptz NOT NULL
);
