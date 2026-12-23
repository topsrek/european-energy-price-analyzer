import { useCallback, useEffect, useReducer, useState } from 'react';
import type { RegionConfig } from '@/config/regions';
import type { DataResolution, EnergyPrice } from '@/types/energy-data';
import { getLatestTimestamp } from '@/utils/data-utils';
import { downloadPrices, downloadRecentPrices, loadSavedPrices } from '@/utils/price-download';
import { isMissingPriceFile, MissingPriceFileError, priceLoadErrorMessage } from '@/utils/price-load-error';
import {
  initialPriceDataState,
  PriceErrors,
  PriceSeries,
  priceDataReducer,
} from '@/utils/price-data-state';
import { needsFullHistory } from '@/utils/recent-prices';

interface CachedPrices {
  data: EnergyPrice[];
  latestTimestamp: string;
  /** False while only the latest prices are loaded. */
  complete: boolean;
}

// Shared by all pages, so switching between a country and the comparison reuses downloads.
// Keyed by region + resolution so data of one region is never shown for another.
const priceCache = new Map<string, CachedPrices>();
const cacheKey = (region: RegionConfig, resolution: DataResolution) => `${region.code}:${resolution}`;

/** For tests. */
export const clearPriceDataCache = () => priceCache.clear();

const getDataBaseUrl = () => (import.meta.env.VITE_DATA_BASE_URL ?? '').replace(/\/$/, '');

/** Asks the worker whether cached prices are behind the server; any failure counts as fresh. */
const isCachedDataFresh = async (region: RegionConfig, resolution: DataResolution, latestTimestamp: string) => {
  try {
    const response = await fetch(`${getDataBaseUrl()}/api/data-freshness`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ countryCode: region.marketCode, resolution, latestTimestamp }),
    });
    if (!response.ok) return true;
    const payload = await response.json();
    return payload.fresh !== false;
  } catch {
    return true;
  }
};

const priceFile = (region: RegionConfig, resolution: DataResolution) => {
  const { hourly, hourlyRecent, interval } = region.dataFiles;
  const path = resolution === 'interval' ? interval : hourly;
  if (!path) return null;
  return {
    url: `${getDataBaseUrl()}${path}`,
    recentUrl: resolution === 'hourly' && hourlyRecent ? `${getDataBaseUrl()}${hourlyRecent}` : null,
    intervalMinutes: resolution === 'interval' ? 15 : 60,
  };
};

/** With `recentIsEnough` a region with a long history may return only its latest prices. */
const loadRegionPrices = async (region: RegionConfig, resolution: DataResolution, recentIsEnough: boolean) => {
  const key = cacheKey(region, resolution);
  const cached = priceCache.get(key);
  if (cached && (cached.complete || recentIsEnough)) return cached.data;

  const file = priceFile(region, resolution);
  if (!file) throw new MissingPriceFileError();

  const recent = recentIsEnough && file.recentUrl ? await downloadRecentPrices(file.recentUrl, file.intervalMinutes) : null;
  const data = recent ?? await downloadPrices(file.url, file.intervalMinutes);
  priceCache.set(key, { data, latestTimestamp: getLatestTimestamp(data), complete: !recent });
  return data;
};

/**
 * Loads all regions in parallel; one failing region does not block the others.
 * A failed region keeps its `fallback` prices (older data), or those saved in this browser by an
 * earlier visit. Its error is reported either way, and nothing older enters `priceCache`.
 */
const loadAllRegionPrices = async (
  regions: RegionConfig[],
  resolution: DataResolution,
  { recentIsEnough = false, fallback = {} }: { recentIsEnough?: boolean; fallback?: PriceSeries } = {}
) => {
  const series: PriceSeries = {};
  const errors: PriceErrors = {};
  await Promise.all(regions.map(async (region) => {
    try {
      series[region.code] = await loadRegionPrices(region, resolution, recentIsEnough);
    } catch (error) {
      console.warn(`Failed to load ${region.code} ${resolution} price data:`, error);
      errors[region.code] = priceLoadErrorMessage(error, region, resolution === 'interval');
      const file = priceFile(region, resolution);
      const older = fallback[region.code]
        ?? (file && !isMissingPriceFile(error) ? await loadSavedPrices(file.url, file.intervalMinutes) : null);
      if (older) series[region.code] = older;
    }
  }));
  return { series, errors };
};

/** How often a visible tab looks for newer prices (they are published once a day). */
const REFRESH_INTERVAL_MS = 10 * 60_000;

/**
 * Calls `refresh` while the page is visible: regularly, when the user returns to a tab after a
 * while, and at once when the connection comes back.
 */
const useRefreshWhileVisible = (refresh: () => void) => {
  useEffect(() => {
    let last = Date.now();
    const run = () => {
      last = Date.now();
      refresh();
    };
    const runIfDue = () => {
      if (document.visibilityState === 'visible' && Date.now() - last >= REFRESH_INTERVAL_MS) run();
    };
    const timer = window.setInterval(runIfDue, 60_000);
    document.addEventListener('visibilitychange', runIfDue);
    window.addEventListener('online', run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', runIfDue);
      window.removeEventListener('online', run);
    };
  }, [refresh]);
};

/**
 * Price datasets for `regions` (pass a memoized array) at `resolution`, as the explicit
 * state machine in `price-data-state.ts`. Cached datasets show at once and are refreshed
 * in the background if the worker reports newer data.
 */
export const usePriceData = (regions: RegionConfig[], resolution: DataResolution) => {
  const [state, dispatch] = useReducer(priceDataReducer, initialPriceDataState);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  useRefreshWhileVisible(retry);

  useEffect(() => {
    let active = true;
    const regionCodes = regions.map((region) => region.code);
    const fromCache = regions.filter((region) => priceCache.has(cacheKey(region, resolution)));

    const run = async () => {
      if (fromCache.length < regions.length) dispatch({ type: 'load', regionCodes });
      let result = await loadAllRegionPrices(regions, resolution, { recentIsEnough: !needsFullHistory(window.location.search) });
      if (!active) return;
      dispatch({ type: 'settled', resolution, ...result });

      // The latest prices are on screen; now the rest of the history.
      if (regions.some((region) => priceCache.get(cacheKey(region, resolution))?.complete === false)) {
        result = await loadAllRegionPrices(regions, resolution, { fallback: result.series });
        if (!active) return;
        dispatch({ type: 'settled', resolution, ...result });
      }

      // Only one refresh pass, for stale cache entries, without re-checking freshness (no loop).
      const freshness = await Promise.all(fromCache.map(async (region) => {
        const cached = priceCache.get(cacheKey(region, resolution));
        return { region, fresh: !cached || await isCachedDataFresh(region, resolution, cached.latestTimestamp) };
      }));
      const stale = freshness.filter(({ fresh }) => !fresh).map(({ region }) => region);
      if (!active || stale.length === 0) return;

      stale.forEach((region) => priceCache.delete(cacheKey(region, resolution)));
      dispatch({ type: 'load', regionCodes });
      const refreshed = await loadAllRegionPrices(regions, resolution, { fallback: result.series });
      if (active) dispatch({ type: 'settled', resolution, ...refreshed });
    };

    void run();
    return () => {
      active = false;
    };
  }, [regions, resolution, attempt]);

  return { state, retry };
};
