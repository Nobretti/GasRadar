import { buildApp } from './api/app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { startScheduler } from './ingest/scheduler.js';

await migrate();
const app = await buildApp();
if (config.runScheduler) startScheduler();
await app.listen({ port: config.port, host: config.host });
