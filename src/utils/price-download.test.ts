import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadPrices, loadSavedPrices, PriceHttpError } from './price-download';

const URL_AT = '/api/at_electricity_prices.bin';
const file = new Uint8Array(readFileSync('public/fr_electricity_prices.bin'));
const ok = () => new Response(file.slice(), { headers: { 'Content-Type': 'application/octet-stream' } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock = vi.fn());
  const stored = new Map<string, Response>();
  vi.stubGlobal('caches', {
    open: async () => ({
      put: async (url: string, response: Response) => void stored.set(url, response),
      match: async (url: string) => stored.get(url)?.clone(),
    }),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete window.__eepaEarlyPrices;
});

/** Runs the download to its end, letting retry delays and timeouts pass. */
const settle = async <T>(promise: Promise<T>) => {
  const result = promise.then((value) => ({ value, error: undefined }), (error) => ({ value: undefined, error }));
  await vi.advanceTimersByTimeAsync(120_000);
  return result;
};

describe('price download', () => {
  it.each([['connection errors', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['server errors', () => Promise.resolve(new Response(null, { status: 503 }))]])('retries %s', async (_name, fail) => {
    fetchMock.mockImplementationOnce(fail).mockImplementationOnce(fail).mockResolvedValueOnce(ok());
    const { value } = await settle(downloadPrices(URL_AT, 60));
    expect(value!.length).toBeGreaterThan(1000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('gives up after three attempts', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 500 })));
    const { error } = await settle(downloadPrices(URL_AT, 60));
    expect(error).toBeInstanceOf(PriceHttpError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not retry a missing file', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    const { error } = await settle(downloadPrices(URL_AT, 60));
    expect(error).toMatchObject({ status: 404 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not wait forever for a server that never answers', async () => {
    fetchMock.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce(ok());
    const { value } = await settle(downloadPrices(URL_AT, 60));
    expect(value).toBeDefined();
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it('uses the request index.html already started, once', async () => {
    window.__eepaEarlyPrices = { [URL_AT]: Promise.resolve(ok()) };
    await settle(downloadPrices(URL_AT, 60));
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(ok());
    await settle(downloadPrices(URL_AT, 60));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the last download for use without a connection', async () => {
    expect(await loadSavedPrices(URL_AT, 60)).toBeNull();
    fetchMock.mockResolvedValueOnce(ok());
    const { value } = await settle(downloadPrices(URL_AT, 60));
    expect(await loadSavedPrices(URL_AT, 60)).toEqual(value);

    // With saved prices at hand it gives up sooner.
    fetchMock.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
    expect((await settle(downloadPrices(URL_AT, 60))).error).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('works where the browser offers no cache', async () => {
    vi.stubGlobal('caches', undefined);
    fetchMock.mockResolvedValueOnce(ok());
    expect((await settle(downloadPrices(URL_AT, 60))).value).toBeDefined();
    expect(await loadSavedPrices(URL_AT, 60)).toBeNull();
  });
});
