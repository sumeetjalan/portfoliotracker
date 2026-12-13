import { logger } from './logger.js';

const UA = 'PortfolioTracker/0.1 (personal portfolio monitor)';
const nextSlot = new Map(); // host -> earliest next request time (ms)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Serialises requests per host with a minimum gap between them. */
async function throttle(host, minGapMs) {
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(host) ?? 0);
  nextSlot.set(host, at + minGapMs);
  if (at > now) await sleep(at - now);
}

export async function fetchText(url, { retries = 2, timeoutMs = 10_000, minGapMs = 1000, headers = {} } = {}) {
  const host = new URL(url).host;
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    await throttle(host, minGapMs);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return await res.text();
      lastErr = new Error(`HTTP ${res.status} from ${host}`);
      if (res.status < 500 && res.status !== 429) break; // don't retry client errors
    } catch (err) {
      lastErr = err;
    }
    if (attempt < retries) {
      logger.warn({ host, attempt }, 'fetch failed, retrying');
      await sleep(500 * 2 ** attempt);
    }
  }
  throw lastErr;
}
