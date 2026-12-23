import type { EnergyPrice } from '@/types/energy-data';

export interface PriceTimes {
  /** Epoch ms per record; NaN for an invalid timestamp. */
  times: Float64Array;
  /** Whether all times are valid and ascending, so ranges can be found by binary search. */
  sorted: boolean;
}

// Price arrays are never mutated after creation, so the parsed times can be kept per array.
const cache = new WeakMap<EnergyPrice[], PriceTimes>();

/** Records times that are already known, e.g. from decoding or slicing. */
export const rememberPriceTimes = (prices: EnergyPrice[], known: PriceTimes) => {
  cache.set(prices, known);
};

/** Epoch times of a price series, parsed once per array (tens of thousands of timestamps). */
export const getPriceTimes = (prices: EnergyPrice[]): PriceTimes => {
  const cached = cache.get(prices);
  if (cached) return cached;

  const times = new Float64Array(prices.length);
  let sorted = true;
  let previous = -Infinity;
  for (let index = 0; index < prices.length; index += 1) {
    const time = Date.parse(prices[index].timestamp);
    times[index] = time;
    // Written so that NaN also counts as unsorted.
    if (!(time >= previous)) sorted = false;
    previous = time;
  }
  const result = { times, sorted };
  cache.set(prices, result);
  return result;
};

/** Index of the first time >= `value` in ascending `times`. */
export const lowerBound = (times: Float64Array, value: number): number => {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (times[middle] < value) low = middle + 1;
    else high = middle;
  }
  return low;
};
