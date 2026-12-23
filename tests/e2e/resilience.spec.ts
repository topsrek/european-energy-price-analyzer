import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('eepa.hasSeenTour', 'true'));
});

const chart = '[data-series]';

/** Number of loaded prices, as stated under the chart. */
const priceCount = async (page: Page) =>
  Number((await page.getByText(/reale stündliche Preisdatensätze/).innerText()).split('reale')[0].replace(/\D/g, ''));

test.describe('offline', () => {
  test.use({ serviceWorkers: 'allow' });

  test('a visited page opens without a connection and says that prices are saved ones', async ({ page, context }) => {
    await page.goto('/at');
    await expect(page.locator(chart).first()).toBeVisible();
    // The whole history is what gets saved.
    await expect.poll(() => priceCount(page)).toBeGreaterThan(60_000);
    await page.evaluate(() => navigator.serviceWorker.ready);

    await context.setOffline(true);
    await page.goto('/at');
    await expect(page.locator(chart).first()).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Angezeigt werden die zuletzt geladenen Preise');

    const flag = page.locator('img[src$="/at.svg"]').first();
    await expect.poll(() => flag.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

    // Pages that were never opened work too; prices that were never loaded report the error.
    await page.goto('/privacy');
    await expect(page.getByRole('main')).toContainText('eepa-prices-v1');
    await page.goto('/fr');
    await expect(page.getByRole('alert')).toContainText('Verbindung fehlgeschlagen');

    // Back online the open tab recovers by itself.
    await context.setOffline(false);
    await expect(page.locator(chart).first()).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test('a short connection problem is retried without an error message', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/*.bin', (route) => (++requests === 1 ? route.abort() : route.continue()));
  await page.goto('/fr');
  await expect(page.locator(chart).first()).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(requests).toBe(2);
});

test('the last year is requested first, the whole history right after', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('/at');
  await expect(page.locator(chart).first()).toBeVisible();
  const prices = () => requests.filter((path) => path.endsWith('.bin'));
  await expect.poll(prices).toEqual(['/api/at_electricity_prices_recent.bin', '/api/at_electricity_prices.bin']);
  // The history reaches back to October 2018: more than 8 years of hours.
  await expect.poll(() => priceCount(page)).toBeGreaterThan(60_000);

  requests.length = 0;
  await page.goto('/at?start=2019-01-01&end=2019-01-31');
  await expect(page.locator(chart).first()).toBeVisible();
  expect(prices()).toEqual(['/api/at_electricity_prices.bin']);
});

test('without the recent prices the page loads the whole history at once', async ({ page }) => {
  await page.route('**/*_recent.bin', (route) => route.fulfill({ status: 404 }));
  await page.goto('/at');
  await expect(page.locator(chart).first()).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('an open tab picks up newly published prices and moves its range along', async ({ page }) => {
  await page.clock.install();
  // Until the new prices are published, responses end two UTC days early (end date in header bytes 2-3), which is one market
  // day early: its last record, 23:00 UTC, already belongs to the next day.
  let published = false;
  await page.route('**/api/at_electricity_prices*.bin', async (route) => {
    const response = await route.fetch();
    let body = await response.body();
    if (!published) {
      body = Buffer.from(body);
      const packed = body.readUInt16BE(2);
      const day = new Date(Date.UTC(2000 + (packed >> 9), ((packed >> 5) & 15) - 1, (packed & 31) - 2));
      body.writeUInt16BE(((day.getUTCFullYear() - 2000) << 9) | ((day.getUTCMonth() + 1) << 5) | day.getUTCDate(), 2);
    }
    await route.fulfill({ response, body });
  });
  await page.route('**/api/data-freshness', (route) => route.fulfill({ json: { fresh: false } }));

  await page.goto('/at');
  await expect(page.locator(chart).first()).toBeVisible();
  await expect(page).toHaveURL(/end=/);
  const range = () => {
    const params = new URL(page.url()).searchParams;
    return [Date.parse(params.get('start')!), Date.parse(params.get('end')!)];
  };
  const [start, end] = range();

  // Both the recent prices and the history are there.
  await expect.poll(() => priceCount(page)).toBeGreaterThan(60_000);
  published = true;
  await page.clock.runFor('11:00');
  await expect.poll(() => range()[1]).toBe(end + 86_400_000);
  expect(range()[0]).toBe(start + 86_400_000);
});
