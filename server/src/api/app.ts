import Fastify from 'fastify';
import cors from '@fastify/cors';
import compress from '@fastify/compress';
import rateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { findCheapest, findNearbyChargers, getChargerStation, getMeta, getStation } from '../db/queries.js';
import { pool } from '../db/pool.js';
import { geocode } from './geocode.js';

const FUELS = [
  'gasoleo_simples',
  'gasoleo_especial',
  'gasolina_95',
  'gasolina_95_especial',
  'gasolina_98',
  'gasolina_98_especial',
  'gpl',
] as const;

const lat = z.coerce.number().min(-90).max(90);
const lng = z.coerce.number().min(-180).max(180);

const cheapestQuery = z.object({
  lat,
  lng,
  // One or more fuels, comma-separated. `fuel` (single) is still accepted for older clients.
  fuels: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map((f) => f.trim()).filter(Boolean) : undefined))
    .pipe(z.array(z.enum(FUELS)).min(1).max(FUELS.length).optional()),
  fuel: z.enum(FUELS).optional(),
  radius_km: z.coerce.number().min(0.5).max(50).default(5),
  brands: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map((b) => b.trim().toUpperCase()).filter(Boolean) : null)),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  include_unpriced: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

const CONNECTORS = ['type2', 'ccs2', 'chademo', 'tesla', 'schuko', 'other'] as const;

const evNearbyQuery = z.object({
  lat,
  lng,
  radius_km: z.coerce.number().min(0.5).max(50).default(5),
  connectors: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map((c) => c.trim().toLowerCase()).filter(Boolean) : undefined))
    .pipe(z.array(z.enum(CONNECTORS)).min(1).optional()),
  min_kw: z.coerce.number().min(0).max(400).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

const geocodeQuery = z.object({
  q: z.string().trim().min(3).max(200),
  lat: lat.optional(),
  lng: lng.optional(),
});

export async function buildApp() {
  const app = Fastify({
    // Privacy: request logs keep only method and path. No query string (it carries the user's
    // coordinates and search text) and no client IP. The privacy policy (/privacidade) relies on this.
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      serializers: { req: (req: { method: string; url: string }) => ({ method: req.method, path: req.url.split('?')[0] }) },
    },
    // Trust only the nearest N proxies (a client can't spoof its IP with its own X-Forwarded-For).
    trustProxy: config.trustProxyHops > 0 ? (_addr: string, hop: number) => hop < config.trustProxyHops : false,
  });
  await app.register(cors, { origin: true });
  await app.register(compress);
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    if (err instanceof z.ZodError) {
      return reply.status(400).send({ error: 'invalid_request', issues: err.issues });
    }
    // Client errors (e.g. 429 rate limit) are expected traffic, not server faults.
    if ((err.statusCode ?? 500) >= 500) app.log.error(err);
    return reply.status(err.statusCode ?? 500).send({ error: err.statusCode === 429 ? 'rate_limited' : 'internal_error' });
  });

  // Platform health checks (Railway, Docker) must never be rate limited.
  app.get('/health', { config: { rateLimit: false } }, async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  app.get('/v1/meta', async () => getMeta());

  app.get('/v1/stations/cheapest', async (req) => {
    const q = cheapestQuery.parse(req.query);
    const fuels = [...new Set(q.fuels ?? [q.fuel ?? 'gasoleo_simples'])];
    const res = await findCheapest({
      lat: q.lat,
      lng: q.lng,
      fuels,
      radiusKm: q.radius_km,
      brands: q.brands,
      limit: q.limit,
      includeUnpriced: q.include_unpriced,
    });
    return { fuels, ...res };
  });

  app.get('/v1/stations/:id', async (req, reply) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    const st = await getStation(id);
    if (!st) return reply.status(404).send({ error: 'not_found' });
    return st;
  });

  app.get('/v1/ev/nearby', async (req) => {
    const q = evNearbyQuery.parse(req.query);
    return findNearbyChargers({
      lat: q.lat,
      lng: q.lng,
      radiusKm: q.radius_km,
      connectors: q.connectors ? [...new Set(q.connectors)] : null,
      minKw: q.min_kw,
      limit: q.limit,
    });
  });

  app.get('/v1/ev/:id', async (req, reply) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    const st = await getChargerStation(id);
    if (!st) return reply.status(404).send({ error: 'not_found' });
    return st;
  });

  app.get('/v1/geocode', async (req, reply) => {
    const q = geocodeQuery.parse(req.query);
    try {
      const results = await geocode(q.q, q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : undefined);
      return { results };
    } catch (e) {
      req.log.warn(e, 'geocoder failed');
      return reply.status(502).send({ error: 'geocoder_unavailable' });
    }
  });

  return app;
}
