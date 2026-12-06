// DTOs shared by server and app. Type-only: import with `import type`.

export type FuelCode =
  | 'gasoleo_simples'
  | 'gasoleo_especial'
  | 'gasolina_95'
  | 'gasolina_95_especial'
  | 'gasolina_98'
  | 'gasolina_98_especial'
  | 'gpl';

export interface FuelType {
  code: FuelCode;
  label_pt: string;
  label_en: string;
}

export interface Brand {
  code: string; // canonical, e.g. GALP, BP, OUTRAS
  label: string;
  station_count: number;
}

export interface FuelPrice {
  fuel: FuelCode;
  price: number;
  reported_at: string; // ISO timestamp
}

export interface StationResult {
  id: number;
  name: string;
  brand: string; // canonical code
  brand_label: string; // raw brand as shown on the station
  address: string | null;
  locality: string | null;
  municipality: string | null;
  lat: number;
  lng: number;
  distance_m: number;
  /** Cheapest of the requested fuels at this station; null = price unavailable (OSM-only station). */
  price: number | null;
  fuel: FuelCode | null; // which fuel `price` is for
  reported_at: string | null; // ISO timestamp of `price`
  /** Prices for every requested fuel the station sells, cheapest first. */
  prices: FuelPrice[];
}

export interface CheapestResponse {
  fuels: FuelCode[];
  radius_km: number; // radius actually used (may be widened)
  widened: boolean;
  stations: StationResult[];
}

export interface StationDetail {
  id: number;
  name: string;
  brand: string;
  brand_label: string;
  address: string | null;
  locality: string | null;
  postal_code: string | null;
  municipality: string | null;
  district: string | null;
  lat: number;
  lng: number;
  prices: FuelPrice[];
}

export interface MetaResponse {
  fuels: FuelType[];
  brands: Brand[];
  last_ingest_at: string | null;
  ev_last_ingest_at: string | null;
}

// ---- Electric mode ----

export type ConnectorCode = 'type2' | 'ccs2' | 'chademo' | 'tesla' | 'schuko' | 'other';
export type CurrentType = 'AC' | 'DC';

export interface EvConnector {
  connector: ConnectorCode;
  current: CurrentType;
  power_kw: number | null; // null = unknown
  quantity: number;
}

/** Live connector status from an EvStatusProvider; null when no fresh data exists. */
export interface EvLiveStatus {
  available: number;
  occupied: number;
  out_of_service: number;
  total: number;
  source: string;
  observed_at: string; // ISO timestamp
}

export interface EvStationResult {
  id: number;
  name: string;
  operator: string | null;
  address: string | null;
  locality: string | null;
  lat: number;
  lng: number;
  distance_m: number;
  max_power_kw: number | null;
  connectors: EvConnector[]; // fastest first
  usage_cost: string | null;
  live: EvLiveStatus | null;
}

export interface EvNearbyResponse {
  radius_km: number; // radius actually used (may be widened)
  widened: boolean;
  stations: EvStationResult[];
}

export interface GeocodeResult {
  label: string;
  sublabel: string | null;
  lat: number;
  lng: number;
}
