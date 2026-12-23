import { describe, expect, it } from 'vitest';
import { keepInside, linePath, roundTicks, type Point } from '@/utils/chart-geometry';

describe('roundTicks', () => {
  it('returns round values within the domain', () => {
    expect(roundTicks(-58.4, 68, 6)).toEqual([-50, -25, 0, 25, 50]);
    expect(roundTicks(0.01, 0.052, 4)).toEqual([0.02, 0.04]);
  });

  it('copes with an empty or invalid domain', () => {
    expect(roundTicks(5, 5, 5)).toEqual([5]);
    expect(roundTicks(NaN, 5, 5)).toEqual([]);
  });
});

describe('linePath', () => {
  const points: Array<Point | null> = [[0, 0], [10, 5], null, [30, 5], [40, 0]];

  it('breaks the line at missing values', () => {
    expect(linePath(points, { curved: false, connectGaps: false })).toBe('M0,0L10,5M30,5L40,0');
  });

  it('draws across missing values when asked to', () => {
    expect(linePath(points, { curved: false, connectGaps: true })).toBe('M0,0L10,5L30,5L40,0');
  });

  it('keeps a lone value between two gaps visible', () => {
    expect(linePath([null, [10, 5], null], { curved: true, connectGaps: false })).toBe('M10,5h0.1');
  });

  it('never leaves the range of the values in a curve', () => {
    const path = linePath([[0, 10], [10, 10], [20, 90], [30, 90], [40, 10]], { curved: true, connectGaps: false });
    const heights = [...path.matchAll(/-?[\d.]+,(-?[\d.]+)/g)].map((match) => Number(match[1]));
    expect(path).toContain('C');
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...heights)).toBeLessThanOrEqual(90);
  });
});

it('keeps labels inside the chart', () => {
  expect(keepInside(2, 20, 100)).toBe(10);
  expect(keepInside(50, 20, 100)).toBe(50);
  expect(keepInside(99, 20, 100)).toBe(90);
});
