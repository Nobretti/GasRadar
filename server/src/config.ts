import 'dotenv/config';

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://gasradar:gasradar@localhost:5432/gasradar',
  port: Number(process.env.PORT ?? 3100),
  host: process.env.HOST ?? '0.0.0.0',
  runScheduler: process.env.RUN_SCHEDULER === 'true',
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
