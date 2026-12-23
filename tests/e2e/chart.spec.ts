import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('eepa.hasSeenTour', 'true'));
});

const open = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.locator('[data-series]').first()).toBeVisible();
  const chart = page.locator('[data-chart]').first();
  await chart.scrollIntoViewIfNeeded();
  return { chart, box: (await chart.boundingBox())! };
};
const tooltip = '[data-chart-tooltip]';
const line = (page: Page) => page.locator('[data-series="price"]').getAttribute('d');

test('the tooltip names the price under the pointer and stays inside the chart', async ({ page }) => {
  const { box } = await open(page, '/at?start=2026-10-29&end=2026-11-04');
  for (const x of [80, box.width / 2, box.width - 20]) {
    await page.mouse.move(box.x + x, box.y + 200);
    await expect(page.locator(tooltip)).toHaveText(/^\d\d\.\d\d\.2026 \d\d:\d\dStrompreis: -?\d+\.\d\d c\/kWh$/);
    const tip = (await page.locator(tooltip).boundingBox())!;
    expect(tip.x).toBeGreaterThanOrEqual(box.x);
    expect(tip.x + tip.width).toBeLessThanOrEqual(box.x + box.width + 1);
  }
  await page.mouse.move(5, 5);
  await expect(page.locator(tooltip)).toHaveCount(0);
});

test('the wheel zooms, dragging pans and the button resets the view', async ({ page }) => {
  const { box } = await open(page, '/at?start=2026-10-29&end=2026-11-04');
  const whole = await line(page);
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => line(page)).not.toBe(whole);
  await page.waitForTimeout(300);

  const zoomed = await line(page);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + 200, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => line(page)).not.toBe(zoomed);

  await page.getByRole('button', { name: /zoom|zurücksetzen/i }).first().click();
  await expect.poll(() => line(page)).toBe(whole);
});

test('the ruler can be dragged', async ({ page }) => {
  const { box } = await open(page, '/at?start=2026-10-29&end=2026-11-04&c=1&cv=30');
  const handle = (await page.locator('[data-level-handle]').boundingBox())!;
  const y = handle.y + handle.height / 2;
  const value = () => Number(new URL(page.url()).searchParams.get('cv'));
  await page.mouse.move(box.x + 400, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, y + 60, { steps: 4 });
  await page.mouse.up();
  await expect.poll(value).toBeLessThan(28);

  // The line follows the pointer exactly and is let go afterwards.
  const dragged = (await page.locator('[data-level="cutoff"]').boundingBox())!;
  expect(Math.abs(dragged.y - (y + 60))).toBeLessThan(3);
  const settled = value();
  await page.mouse.move(box.x + 400, y);
  expect(value()).toBe(settled);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 412, height: 900 } });

  test('a tap shows the values', async ({ page }) => {
    const { box } = await open(page, '/at?start=2026-10-29&end=2026-11-04');
    await page.touchscreen.tap(box.x + 200, box.y + 150);
    await expect(page.locator(tooltip)).toBeVisible();
  });
});
