import { config } from '../config.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch JSON with timeout + exponential backoff. Requests are made sequentially by callers. */
export async function fetchJson<T>(
  url: string,
  init: RequestInit = {},
  { retries = 4, timeoutMs = 60_000 } = {},
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: { 'User-Agent': config.userAgent, Accept: 'application/json', ...init.headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status} for ${url}`);
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} for ${url}`), { fatal: true });
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
      if ((e as { fatal?: boolean }).fatal || attempt === retries) break;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastErr;
}

export { sleep };
