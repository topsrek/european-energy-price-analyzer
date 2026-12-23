import { beforeEach, expect, it, vi } from 'vitest';
import { EARLY_LOAD_RECENT_REGION_CODES, EARLY_LOAD_REGION_CODES, earlyLoadScript } from '../../build/early-load';
import { regions } from '@/config/regions';
import { needsFullHistory } from '@/utils/recent-prices';
import { DATA_RESOLUTION_STORAGE_KEY, readInitialDataResolution } from '@/utils/analyzer-state';

const run = (url: string) => {
  window.history.replaceState(null, '', url);
  delete window.__eepaEarlyPrices;
  document.head.innerHTML = '';
  // The script as the browser runs it from index.html.
  new Function(earlyLoadScript({
    dataBaseUrl: '',
    regionCodes: EARLY_LOAD_REGION_CODES,
    recentRegionCodes: EARLY_LOAD_RECENT_REGION_CODES,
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

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

it('knows every region', () => {
  expect(EARLY_LOAD_REGION_CODES).toEqual(regions.map((region) => region.code));
  expect(EARLY_LOAD_RECENT_REGION_CODES)
    .toEqual(regions.filter((region) => region.dataFiles.hourlyRecent).map((region) => region.code));
});

it.each(['', '?resolution=15min', '?resolution=interval', '?resolution=hourly', '?resolution=nonsense',
  `?start=${daysAgo(365)}`, `?start=${daysAgo(370)}`, `?start=${daysAgo(371)}`, '?start=2018-10-01', '?start='])(
  'requests the price file the page will ask for (%s)', (query) => {
    for (const stored of [null, 'interval', 'hourly', 'nonsense']) {
      localStorage.clear();
      if (stored) localStorage.setItem(DATA_RESOLUTION_STORAGE_KEY, stored);
      for (const region of regions) {
        const { prices, chunks } = run(`${region.path}${query}`);
        const resolution = readInitialDataResolution();
        const { hourlyRecent } = region.dataFiles;
        const useRecent = resolution === 'hourly' && hourlyRecent && !needsFullHistory(window.location.search);
        expect(prices).toEqual([useRecent ? hourlyRecent : region.dataFiles[resolution]]);
        expect(chunks).toEqual(['/assets/region.js']);
      }
    }
  }
);

it('requests the compared regions only', () => {
  expect(run('/compare').prices).toHaveLength(regions.length);
  expect(run('/compare?regions=fr,at').prices).toEqual(['/api/at_electricity_prices_recent.bin', '/api/fr_electricity_prices.bin']);
  expect(run('/compare?regions=xx').prices).toHaveLength(regions.length);
  expect(run('/compare').chunks).toEqual(['/assets/compare.js']);
});

it('requests nothing on other pages', () => {
  for (const path of ['/', '/at/faqs', '/privacy', '/unknown']) expect(run(path)).toEqual({ prices: [], chunks: [] });
});
