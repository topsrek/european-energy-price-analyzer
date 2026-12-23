import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TimeSeriesPlot from './TimeSeriesPlot';

const rows = [0, 1, 2, 3].map((hour) => ({
  timestamp: `2026-01-01T0${hour}:00:00.000Z`,
  price: hour * 10,
  consumption: hour === 2 ? undefined : hour,
  cost: hour / 10,
}));
const base: ComponentProps<typeof TimeSeriesPlot> = {
  rows,
  series: [
    { key: 'price', label: 'Strompreis', color: 'red', width: 2, axis: 'price' },
    { key: 'consumption', label: 'Verbrauch', color: 'green', width: 2, axis: 'consumption' },
    { key: 'cost', label: 'Kosten', color: 'blue', width: 2, axis: 'cost' },
  ],
  axes: [
    { id: 'price', label: 'c/kWh', domain: [0, 30], format: (value) => value.toFixed(2) },
    { id: 'consumption', label: 'kWh', domain: [0, 4], format: String },
    { id: 'cost', label: '€', domain: [0, 1], format: String },
  ],
  xTicks: rows.map((row) => row.timestamp),
  formatX: (timestamp) => timestamp.slice(11, 16),
  xLabel: 'Datum',
  levels: [{ key: 'zero', value: 0, stroke: 'gray', opacity: 1, dash: '' }, { key: 'far', value: 99, stroke: 'gray', opacity: 1, dash: '' }],
  bands: { areas: [], lines: [], labels: [] },
  curved: false,
  narrow: false,
  renderTooltip: (row, series) => `${row.timestamp} ${series.map((item) => item.key).join(',')}`,
};

let container: HTMLElement;
let root: ReturnType<typeof createRoot>;
const draw = (props: Partial<typeof base> = {}) => act(() => root.render(<TimeSeriesPlot {...base} {...props} />));
const path = (key: string) => container.querySelector(`[data-series="${key}"]`)?.getAttribute('d');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(494);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(370);
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Plot area: x 64 to 364 (two axes of 60 px on the right), y 20 to 320.
it('draws every series on its own axis', () => {
  draw();
  expect(path('price')).toBe('M64,320L164,220L264,120L364,20');
  expect(path('consumption')).toBe('M64,320L164,245M364,95h0.1');
  expect(path('cost')).toBe('M64,320L164,290L264,260L364,230');
  expect(container.textContent).toContain('kWh');
  expect(container.textContent).toContain('€');
});

it('lists a hidden series in the legend without drawing it', () => {
  draw({ series: base.series.map((item) => ({ ...item, hidden: item.key === 'cost' })), axes: base.axes.slice(0, 2) });
  expect(path('cost')).toBeUndefined();
  expect(container.querySelector('ul')!.textContent).toBe('StrompreisVerbrauchKosten');
});

it('leaves out levels beyond the axis', () => {
  draw();
  expect([...container.querySelectorAll('[data-level]')].map((line) => line.getAttribute('data-level'))).toEqual(['zero']);
});

it('shows the values nearest to the pointer', () => {
  draw();
  const area = container.querySelector('[role="img"]')!;
  const move = (clientX: number, clientY: number) => act(() => void area.dispatchEvent(new MouseEvent('mousemove', { clientX, clientY, bubbles: true })));
  const tooltip = () => container.querySelector('[data-chart-tooltip]')?.textContent;

  move(270, 100);
  expect(tooltip()).toBe('2026-01-01T02:00:00.000Z price,cost');
  move(320, 100);
  expect(tooltip()).toBe('2026-01-01T03:00:00.000Z price,consumption,cost');
  move(20, 100);
  expect(tooltip()).toBeUndefined();
});

it('copes with no rows and with a single one', () => {
  draw({ rows: [], xTicks: [] });
  expect(path('price')).toBe('');
  draw({ rows: rows.slice(1, 2), xTicks: [] });
  expect(path('price')).toBe('M214,220h0.1');
});
