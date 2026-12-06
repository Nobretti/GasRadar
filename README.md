# GasRadar ⛽

Find the **cheapest fuel near you in Portugal**: by GPS, or around any address you search.
Filter by fuel type and brand (Galp, BP, Repsol, Cepsa/Moeve, Prio, Intermarché, …).

```
app/     Expo (React Native) app: map + cheapest-station card, search, filters
server/  Fastify API + ingestion (DGEG prices, OpenStreetMap stations) on Postgres/PostGIS
shared/  TypeScript DTOs shared by both
```

## Quick start (local)

Requires Node 22.13+ (Expo SDK 58), Docker.

```bash
npm install
npm run db:up                         # PostGIS on localhost:5440
cp server/.env.example server/.env
npm run ingest                        # ~2 min: DGEG prices + OSM stations + merge
npm run server:dev                    # API on http://localhost:3100
npm run app                           # Expo dev server — scan the QR with Expo Go
npm run web                           # desktop: opens the app in your browser (http://localhost:8081)
```

The app finds the API at `http://<your-PC-LAN-IP>:3100` automatically in development.
On Windows, allow Node through the firewall for private networks, or the phone can't reach it.
For builds set `EXPO_PUBLIC_API_URL=https://your-api.example.com`.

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

## Data

| Source | What | Refresh |
|---|---|---|
| [DGEG – Preços dos Combustíveis Online](https://precoscombustiveis.dgeg.gov.pt) | Every station on mainland Portugal that is legally required to report prices: ~3,100 stations, 7 fuels | 07:00, 13:00, 20:00 + nightly full run |
| OpenStreetMap (Overpass) | Station locations; adds stations DGEG doesn't list (incl. Madeira & Azores) with "price unavailable" | nightly |

OSM features are linked to DGEG stations (same brand ≤150 m, or any ≤60 m). Unmatched ones become OSM-only stations.
Endpoint knowledge for DGEG lives only in `server/src/ingest/dgeg.ts`.

> ⚠️ **Before a public release:** the DGEG API is undocumented and DGEG states that reuse
> of the data in third-party apps requires a formal agreement. Request one first.
> The default geocoder is the public Photon instance (komoot), which is fair-use only. Self-host Photon or use a paid geocoder for production (`PHOTON_URL`).
> OSM data is ODbL: keep the "© OpenStreetMap contributors" attribution (shown on the Filters screen).

## API

| Endpoint | |
|---|---|
| `GET /v1/stations/cheapest?lat&lng&fuels=gasoleo_simples,gasolina_95&radius_km=5&brands=GALP,BP&limit=30` | Each station ranks by its cheapest selected fuel, then by distance. Every selected fuel's price is listed in `prices`. Widens 5→10→20→50 km if nothing is found. The single `fuel=` form still works. |
| `GET /v1/stations/:id` | Station with all its fuel prices |
| `GET /v1/meta` | Fuels, brands (with counts), last ingest time |
| `GET /v1/geocode?q=&lat&lng` | Address search, Portugal only, cached |
| `GET /health` | |

Fuels: `gasoleo_simples`, `gasolina_95`, `gasoleo_especial`, `gasolina_95_especial`, `gasolina_98`, `gasolina_98_especial`, `gpl`.

## Tests

```bash
npm test                              # server unit tests (vitest)
npm run typecheck -w server
npm run typecheck -w app
```
