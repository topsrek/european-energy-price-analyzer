import { beforeEach, expect, it, vi } from 'vitest';
import { EARLY_LOAD_REGION_CODES, earlyLoadScript } from '../../build/early-load';
import { regions } from '@/config/regions';
import { DATA_RESOLUTION_STORAGE_KEY, readInitialDataResolution } from '@/utils/analyzer-state';

const run = (url: string) => {
  window.history.replaceState(null, '', url);
  delete window.__eepaEarlyPrices;
  document.head.innerHTML = '';
  // The script as the browser runs it from index.html.
  new Function(earlyLoadScript({
    dataBaseUrl: '',
    regionCodes: EARLY_LOAD_REGION_CODES,
    chunks: { region: ['/assets/region.js'], compare: ['/assets/compare.js'] },
  }))();
  return {
    prices: Object.keys(window.__eepaEarlyPrices ?? {}),
    chunks: [...document.head.querySelectorAll('link')].map((link) => link.getAttribute('href')),
  };
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
});

it('knows every region', () => {
  expect(EARLY_LOAD_REGION_CODES).toEqual(regions.map((region) => region.code));
});

it.each(['', '?resolution=15min', '?resolution=interval', '?resolution=hourly', '?resolution=nonsense'])(
  'requests the price file the page will ask for (%s)', (query) => {
    for (const stored of [null, 'interval', 'hourly', 'nonsense']) {
      localStorage.clear();
      if (stored) localStorage.setItem(DATA_RESOLUTION_STORAGE_KEY, stored);
      for (const region of regions) {
        const { prices, chunks } = run(`${region.path}${query}`);
        expect(prices).toEqual([region.dataFiles[readInitialDataResolution()]]);
        expect(chunks).toEqual(['/assets/region.js']);
      }
    }
  }
);

it('requests the compared regions only', () => {
  expect(run('/compare').prices).toHaveLength(regions.length);
  expect(run('/compare?regions=fr,at').prices).toEqual(['/api/at_electricity_prices.bin', '/api/fr_electricity_prices.bin']);
  expect(run('/compare?regions=xx').prices).toHaveLength(regions.length);
  expect(run('/compare').chunks).toEqual(['/assets/compare.js']);
});

it('requests nothing on other pages', () => {
  for (const path of ['/', '/at/faqs', '/privacy', '/unknown']) expect(run(path)).toEqual({ prices: [], chunks: [] });
});
