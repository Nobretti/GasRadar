import pg from 'pg';
import { config } from '../config.js';

// Return NUMERIC as JS number (prices are 3-decimal, safe as float).
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
