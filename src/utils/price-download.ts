import type { EnergyPrice } from '@/types/energy-data';
import { decodeOptimizedBinaryEnergyPrices } from '@/utils/optimized-binary-decoder';

/** Holds the last downloaded price files, so prices can be shown without a connection. */
export const SAVED_PRICES_CACHE = 'eepa-prices-v1';

const RETRY_DELAYS_MS = [1000, 3000];
/** Until the server starts answering. */
const RESPONSE_TIMEOUT_MS = 10_000;
/** Shorter for the recent prices, because the full file is requested next. */
const RECENT_RESPONSE_TIMEOUT_MS = 5_000;
/** For the whole download; generous because slow connections are not failures. */
const DOWNLOAD_TIMEOUT_MS = 60_000;

declare global {
  interface Window {
    /** Price requests started by the inline script in index.html (build/early-load.ts). */
    __eepaEarlyPrices?: Record<string, Promise<Response>>;
  }
}

export class PriceHttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP error! status: ${status}`);
    this.name = 'PriceHttpError';
  }
}

/** Trying again helps with connection problems, server errors and rate limits, not with e.g. 404. */
const isRetryable = (error: unknown) =>
  !(error instanceof PriceHttpError) || error.status >= 500 || error.status === 408 || error.status === 429;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const withTimeout = <T>(promise: Promise<T>, ms: number, onTimeout?: () => void): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`No response within ${ms} ms`));
      onTimeout?.();
    }, ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });

/** The request index.html already started for this URL; each can be used once. */
const takeEarlyResponse = (url: string): Promise<Response> | undefined => {
  const early = window.__eepaEarlyPrices?.[url];
  if (early) delete window.__eepaEarlyPrices![url];
  return early;
};

const download = async (url: string, responseTimeoutMs = RESPONSE_TIMEOUT_MS): Promise<ArrayBuffer> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const response = await withTimeout(
    takeEarlyResponse(url) ?? fetch(url, { signal: controller.signal }),
    responseTimeoutMs,
    abort
  );
  if (!response.ok) throw new PriceHttpError(response.status);
  // An SPA fallback page would otherwise be decoded as (garbage) price data.
  if (response.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`Expected binary price data but got HTML from ${url}`);
  }
  return withTimeout(response.arrayBuffer(), DOWNLOAD_TIMEOUT_MS, abort);
};

// The Cache API is missing on plain-HTTP origins and can fail (storage full or blocked);
// saved prices are only an extra, so every failure means "nothing saved".
const savePrices = async (url: string, buffer: ArrayBuffer) => {
  try {
    const cache = await caches.open(SAVED_PRICES_CACHE);
    await cache.put(url, new Response(buffer, { headers: { 'Content-Type': 'application/octet-stream' } }));
  } catch {
    // See above.
  }
};

const readSavedPrices = async (url: string): Promise<ArrayBuffer | null> => {
  try {
    const cache = await caches.open(SAVED_PRICES_CACHE);
    return await (await cache.match(url))?.arrayBuffer() ?? null;
  } catch {
    return null;
  }
};

/**
 * Downloads and decodes a small price file with only the latest prices. Null if that fails: there
 * is one attempt, because the full file with its retries is the way out.
 */
export const downloadRecentPrices = async (url: string, intervalMinutes: number): Promise<EnergyPrice[] | null> => {
  try {
    return decodeOptimizedBinaryEnergyPrices(await download(url, RECENT_RESPONSE_TIMEOUT_MS), { intervalMinutes });
  } catch {
    return null;
  }
};

/** Downloads and decodes a price file; connection problems are retried before giving up. */
export const downloadPrices = async (url: string, intervalMinutes: number): Promise<EnergyPrice[]> => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const buffer = await download(url);
      const prices = decodeOptimizedBinaryEnergyPrices(buffer, { intervalMinutes });
      void savePrices(url, buffer);
      return prices;
    } catch (error) {
      if (!isRetryable(error) || navigator.onLine === false) throw error;
      // With saved prices to fall back on, showing those soon beats a long wait.
      const maxRetries = await readSavedPrices(url) ? 1 : RETRY_DELAYS_MS.length;
      if (attempt >= maxRetries) throw error;
      await wait(RETRY_DELAYS_MS[attempt]);
    }
  }
};

/** Prices of the last successful download in this browser, or null. */
export const loadSavedPrices = async (url: string, intervalMinutes: number): Promise<EnergyPrice[] | null> => {
  const buffer = await readSavedPrices(url);
  if (!buffer) return null;
  try {
    return decodeOptimizedBinaryEnergyPrices(buffer, { intervalMinutes });
  } catch {
    return null;
  }
};
