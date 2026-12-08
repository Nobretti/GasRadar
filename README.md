# GasRadar ⛽

Find the **cheapest fuel near you in Portugal**: by GPS, or around any address you search.
Filter by fuel type and brand (Galp, BP, Repsol, Cepsa/Moeve, Prio, Intermarché, …).

**Electric mode** (⚡ toggle, top right): EV charging stations nearby, filtered by plug type and minimum power,
with an estimated charge time for your car (battery, charge from/to %, AC and DC limits under Filtros).

```
app/     Expo (React Native) app: map + cheapest-station card, search, filters, electric mode
server/  Fastify API + ingestion (DGEG prices, OpenStreetMap stations, Open Charge Map chargers) on Postgres/PostGIS
shared/  TypeScript DTOs shared by both
```

## Quick start (local)

Requires Node 22.13+ (Expo SDK 58), Docker.

```bash
npm install
npm run db:up                         # PostGIS on localhost:5440
cp server/.env.example server/.env
npm run ingest                        # ~2 min: DGEG prices + OSM stations + merge (+ EV chargers if OCM_API_KEY is set)
npm run ingest:ev -w server           # EV chargers only (needs OCM_API_KEY in server/.env)
npm run server:dev                    # API on http://localhost:3100
npm run app                           # Expo dev server — scan the QR with Expo Go
npm run web                           # desktop: opens the app in your browser (http://localhost:8081)
```

The app finds the API at `http://<your-PC-LAN-IP>:3100` automatically in development.
On Windows, allow Node through the firewall for private networks, or the phone can't reach it.
For builds set `EXPO_PUBLIC_API_URL=https://your-api.example.com`.

### Android builds (APK / AAB)

Builds run on EAS (Expo's cloud). Local builds on Windows fail on the 260-char path limit in the native C++ steps.

Size settings in `app.json > expo-build-properties`:
- arm64 only
- R8 minify and resource shrinking
- compressed JS bundle and native libraries

```bash
cd app
npx eas-cli@latest login               # once (free Expo account)
npx eas-cli@latest init                # once: links the project
npm run android:apk                    # installable APK (profile "apk")
npm run android:aab                    # Play Store bundle (profile "production")
```

**Environment variable:** EAS doesn't upload `app/.env`, so set `EXPO_PUBLIC_API_URL` as an EAS environment variable for `preview` and `production`.

**Maps need no API key.**
- **Android:** Leaflet + OpenStreetMap in a WebView (`StationMap.android.tsx`). `react-native.config.js` keeps `react-native-maps` and the Google Maps SDK out of the Android build.
- **iOS:** native Apple Maps.
- **Web:** Leaflet.

### Branding

The logo sources are in `app/assets/brand/*.svg`. The PNGs in `app/assets/` (app icon, Android adaptive layers, splash, favicon, `logo.png`) are rendered from them.

### Desktop (web)

The same app runs in a desktop browser through Expo web:
- **Map:** Leaflet with OpenStreetMap tiles (`StationMap.web.tsx`). The phone app keeps native maps (`StationMap.tsx`).
- **Layout:** in windows at least 768 px wide, results sit in a left sidebar instead of the bottom panel.
- **Directions:** `Ir` opens Google Maps directions in a new tab.
- **Location:** uses the browser's location. If you block it, or don't answer the prompt within 10 s, the app shows Lisbon. Search any address to test other areas.
- **Static build:** `npm run build:web -w app` writes `app/dist/`, which you can serve from any static host. Set `EXPO_PUBLIC_API_URL` when you build it.

The public OSM tile server is fine for testing. Use a tile provider for production traffic.

Whole backend in Docker (API + nightly/3×-daily ingestion cron): `docker compose up -d --build`.

### Deploy the server on Railway

1. **Database:** in a Railway project, add **PostGIS** from the template gallery (search "PostGIS").
   The plain Postgres template has no PostGIS, and the API would refuse to start.
2. **API service:** add a service from this GitHub repo. In **Settings**, set **Root Directory** to `server`.
   Railway then builds `server/Dockerfile` by itself; the image needs nothing outside `server/`.
3. **API variables:**

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | reference the database's private URL: `${{PostGIS.DATABASE_URL}}` (use your DB service's name) |
   | `RUN_SCHEDULER` | `true` (ingestion crons; the first full ingest runs at boot while the DB is empty) |
   | `OCM_API_KEY` | your Open Charge Map key (electric mode) |

   Railway sets `PORT`, and the server reads the client IP from Railway's proxy automatically (`TRUST_PROXY_HOPS`).
   Only if you connect through the DB's *public* TCP proxy instead of the private URL: set `DATABASE_SSL=no-verify`.
4. **Settings:** set the Healthcheck Path to `/health`, keep **1 replica** (the scheduler must not run twice),
   and under Networking click **Generate Domain**.
5. **Point the app at it:** `EXPO_PUBLIC_API_URL=https://<your-domain>.up.railway.app` (in `app/.env`, or as an EAS env var for builds).

A fresh deploy is ready about 2–3 minutes after it starts, once the first ingest has filled the database. Follow it in the service logs.

**Copy your local data instead:** this skips the first ingest and copies everything you already fetched (stations, prices, price history, EV chargers):

```powershell
# PostGIS service > Variables > DATABASE_PUBLIC_URL
.\server\scripts\copy-db-to-railway.ps1 -TargetUrl "postgresql://postgres:<password>@<host>.proxy.rlwy.net:<port>/railway"
```

- **Requirements:** the local db container must be running. The script runs `pg_dump`/`psql` inside it, so no Postgres tools need to be installed.
- **Schema:** missing migrations are applied first.
- **Safety:** the target's data is replaced in a single transaction, so a failure leaves it untouched.
- **Backup:** add `-OutFile gasradar-data.sql` to also keep the dump.

## Data

| Source | What | Refresh |
|---|---|---|
| [DGEG – Preços dos Combustíveis Online](https://precoscombustiveis.dgeg.gov.pt) | Every station on mainland Portugal that is legally required to report prices: ~3,100 stations, 7 fuels | Every 30 min 06:00–24:00, hourly at night + nightly full run (03:30) |
| OpenStreetMap (Overpass) | Station locations; adds stations DGEG doesn't list (incl. Madeira & Azores) with "price unavailable" | nightly |
| [Open Charge Map](https://openchargemap.org) | EV charging stations in Portugal: plugs, AC/DC, power (kW), operator, cost text. Needs a free API key (`OCM_API_KEY`) | nightly |

OSM features are linked to DGEG stations (same brand ≤150 m, or any ≤60 m). Unmatched ones become OSM-only stations.
Endpoint knowledge for DGEG lives only in `server/src/ingest/dgeg.ts`.

> ⚠️ **Before a public release:** the DGEG API is undocumented and DGEG states that reuse
> of the data in third-party apps requires a formal agreement. Request one first.
> The default geocoder is the public Photon instance (komoot), which is fair-use only. Self-host Photon or use a paid geocoder for production (`PHOTON_URL`).
> OSM data is ODbL: keep the "© OpenStreetMap contributors" attribution (shown on the Filters screen).
> Open Charge Map data is CC BY 4.0: keep its attribution (also on the Filters screen).

### Electric mode

- **Setup:** create a free key at openchargemap.org (My Profile → My Apps), set `OCM_API_KEY` in `server/.env`, then run `npm run ingest:ev -w server`. Without a key the EV ingest is skipped and electric mode shows no stations.
- **Charge time** is an estimate (`shared/chargeTime.ts`): energy = battery × (to − from); rate = min(charger kW, car AC/DC limit), × 0.9 for AC and × 0.8 for DC to account for taper. Connectors with unknown power give no estimate.
- **Live status / queue ("3 de 4 livres")** has no public source in Portugal. MOBI.E shares connector status over OCPI only with registered operators and service providers. The slot is ready: implement `EvStatusProvider` in `server/src/ev/status.ts`, register it, and set `EV_STATUS_PROVIDER`. Status is then polled every 2 min and shown when under 15 min old.

## API

| Endpoint | |
|---|---|
| `GET /v1/stations/cheapest?lat&lng&fuels=gasoleo_simples,gasolina_95&radius_km=5&brands=GALP,BP&limit=30` | Each station ranks by its cheapest selected fuel, then by distance. Every selected fuel's price is listed in `prices`. Widens 5→10→20→50 km if nothing is found. The single `fuel=` form still works. |
| `GET /v1/stations/:id` | Station with all its fuel prices |
| `GET /v1/meta` | Fuels, brands (with counts), last ingest time, last EV ingest time |
| `GET /v1/ev/nearby?lat&lng&radius_km=5&connectors=type2,ccs2&min_kw=50&limit=30` | EV chargers by distance, with connectors (fastest first) and `live` status when fresh. Widens 5→10→20→50 km if none is found. Connectors: `type2`, `ccs2`, `chademo`, `tesla`, `schuko`, `other`. |
| `GET /v1/ev/:id` | One charging station |
| `GET /v1/geocode?q=&lat&lng` | Address search, Portugal only, cached |
| `GET /health` | |

Fuels: `gasoleo_simples`, `gasolina_95`, `gasoleo_especial`, `gasolina_95_especial`, `gasolina_98`, `gasolina_98_especial`, `gpl`.

## Tests

```bash
npm test                              # server unit tests (vitest)
npm run typecheck -w server
npm run typecheck -w app
```
