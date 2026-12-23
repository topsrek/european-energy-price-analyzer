import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { recentPrices } from '../../build/recent-prices';
import { decodeOptimizedBinaryEnergyPrices } from '@/utils/optimized-binary-decoder';
import { needsFullHistory } from '@/utils/recent-prices';

const decode = (file: Buffer) => decodeOptimizedBinaryEnergyPrices(new Uint8Array(file).buffer);

it('cuts the last 400 days from a price file', () => {
  const file = readFileSync('public/at_electricity_prices.bin');
  const recent = decode(recentPrices(file));
  const all = decode(file);
  expect(recent).toEqual(all.slice(-recent.length));
  const days = (Date.parse(all.at(-1)!.timestamp.slice(0, 10)) - Date.parse(recent[0].timestamp.slice(0, 10))) / 86_400_000;
  expect(days).toBe(399);
});

it('leaves a short history as it is', () => {
  const recent = recentPrices(readFileSync('public/at_electricity_prices.bin'));
  expect(recentPrices(recent)).toBe(recent);
});

it('needs the full history only for a start date before the last year', () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  expect(needsFullHistory('')).toBe(false);
  expect(needsFullHistory(`?start=${daysAgo(366)}`)).toBe(false);
  expect(needsFullHistory(`?start=${daysAgo(400)}`)).toBe(true);
});
