CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE fuel_types (
  code      text PRIMARY KEY,
  dgeg_id   int UNIQUE NOT NULL,
  label_pt  text NOT NULL,
  label_en  text NOT NULL,
  sort      int NOT NULL
);

INSERT INTO fuel_types (code, dgeg_id, label_pt, label_en, sort) VALUES
  ('gasoleo_simples',      2101, 'Gasóleo simples',       'Diesel',            1),
  ('gasolina_95',          3201, 'Gasolina simples 95',   'Petrol 95',         2),
  ('gasoleo_especial',     2105, 'Gasóleo especial',      'Premium diesel',    3),
  ('gasolina_95_especial', 3205, 'Gasolina especial 95',  'Premium petrol 95', 4),
  ('gasolina_98',          3400, 'Gasolina 98',           'Petrol 98',         5),
  ('gasolina_98_especial', 3405, 'Gasolina especial 98',  'Premium petrol 98', 6),
  ('gpl',                  1120, 'GPL Auto',              'LPG',               7);

CREATE TABLE stations (
  id            serial PRIMARY KEY,
  dgeg_id       int UNIQUE,
  osm_id        text UNIQUE,
  name          text NOT NULL,
  brand         text NOT NULL,          -- canonical code (GALP, BP, ..., OUTRAS)
  brand_raw     text,                   -- as reported by the source
  station_type  text,
  address       text,
  locality      text,
  postal_code   text,
  municipality  text,
  district      text,
  geom          geography(Point, 4326) NOT NULL,
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (dgeg_id IS NOT NULL OR osm_id IS NOT NULL)
);
CREATE INDEX stations_geom_idx ON stations USING gist (geom);
CREATE INDEX stations_brand_idx ON stations (brand);

CREATE TABLE prices (
  station_id   int NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  fuel_code    text NOT NULL REFERENCES fuel_types(code),
  price        numeric(6,3) NOT NULL,
  reported_at  timestamptz NOT NULL,
  PRIMARY KEY (station_id, fuel_code)
);
CREATE INDEX prices_fuel_price_idx ON prices (fuel_code, price);

CREATE TABLE price_history (
  station_id   int NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  fuel_code    text NOT NULL,
  price        numeric(6,3) NOT NULL,
  reported_at  timestamptz NOT NULL,
  recorded_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX price_history_station_idx ON price_history (station_id, fuel_code, reported_at);

-- Append to history whenever a price is new or changes.
CREATE FUNCTION record_price_history() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.price IS DISTINCT FROM OLD.price THEN
    INSERT INTO price_history (station_id, fuel_code, price, reported_at)
    VALUES (NEW.station_id, NEW.fuel_code, NEW.price, NEW.reported_at);
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER prices_history_trg
AFTER INSERT OR UPDATE ON prices
FOR EACH ROW EXECUTE FUNCTION record_price_history();

-- Raw OSM stations (staging for merge)
CREATE TABLE osm_stations (
  osm_id     text PRIMARY KEY,
  name       text,
  brand      text NOT NULL,
  brand_raw  text,
  address    text,
  geom       geography(Point, 4326) NOT NULL
);
CREATE INDEX osm_stations_geom_idx ON osm_stations USING gist (geom);

CREATE TABLE ingest_runs (
  id           serial PRIMARY KEY,
  source       text NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  ok           boolean,
  stats        jsonb
);
