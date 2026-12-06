import 'dotenv/config';

// Set automatically by Railway in every deployment.
const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT_ID);

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://gasradar:gasradar@localhost:5432/gasradar',
  // TLS to Postgres: '' (off: local / Railway private network), 'true' (verified), 'no-verify'
  // (self-signed, e.g. Railway's public TCP proxy).
  databaseSsl: process.env.DATABASE_SSL ?? '',
  port: Number(process.env.PORT ?? 3100),
  host: process.env.HOST ?? '0.0.0.0',
  // Reverse proxies in front of the API. Railway's edge is one hop, so the client IP (used by the
  // rate limit) is read from X-Forwarded-For instead of every request looking like the proxy.
  trustProxyHops: Number(process.env.TRUST_PROXY_HOPS ?? (onRailway ? 1 : 0)),
  runScheduler: process.env.RUN_SCHEDULER === 'true',
  // With the scheduler on: run a full ingest at boot when the database has no stations yet
  // (fresh deploy), instead of waiting for the 03:30 run.
  ingestOnEmpty: process.env.INGEST_ON_EMPTY !== 'false',
  userAgent: process.env.HTTP_USER_AGENT ?? 'GasRadar/0.1 (fuel price app)',
  dgegBaseUrl: process.env.DGEG_BASE_URL ?? 'https://precoscombustiveis.dgeg.gov.pt/api/PrecoComb',
  // Comma-separated list; tried in order.
  overpassUrls: (process.env.OVERPASS_URLS ??
    'https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter,https://overpass.private.coffee/api/interpreter'
  ).split(','),
  photonUrl: process.env.PHOTON_URL ?? 'https://photon.komoot.io/api/',
  // Electric mode. Without a key the `ev` ingest is skipped.
  ocmApiKey: process.env.OCM_API_KEY ?? '',
  ocmUrl: process.env.OCM_URL ?? 'https://api.openchargemap.io/v3',
  // Name of a registered EvStatusProvider (src/ev/status.ts); empty = no live status.
  evStatusProvider: process.env.EV_STATUS_PROVIDER ?? '',
};
