import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

// The weather is set by the test, for cities no other test uses. The real provider is never asked here.
const set = (page: Page, city: string, weather: object = {}) => page.request.post('/__test/weather', { data: { city, ...weather } });
const move = async (page: Page, city: string) => { await call(page, 'profile', { city }, 'PATCH'); await page.goto('/'); };
const shot = (page: Page, name: string) => process.env.SKY_SHOTS ? page.screenshot({ path: `${process.env.SKY_SHOTS}/${name}.png`, fullPage: true }) : undefined;

test('one line on Home and in Genie names the weather, its source, licence and time, on every width', async ({ page }) => {
  await visit(page);
  await expect(page.locator('.sky')).toHaveCount(0);
  await set(page, 'Chennai', { code: 63, temperature: 27.6, condition: 'Rain' });
  await move(page, 'Chennai');
  const line = page.locator('.sky');
  await expect(line).toContainText('Rain, 28 °C in Chennai.');
  await expect(line).toContainText(/Weather data by Open-Meteo\.com, CC BY 4\.0, rounded\. As of \d/);
  await expect(line.getByRole('link', { name: 'Open-Meteo.com' })).toHaveAttribute('href', 'https://open-meteo.com/');
  await expect(line.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
  await healthy(page);
  await shot(page, 'sky-home');
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(line).toBeVisible();
  await fits(page);
  await shot(page, 'sky-home-phone');
  await page.goto('/genie');
  await expect(line).toBeVisible();
  await fits(page);
  await healthy(page);
  await shot(page, 'sky-genie-phone');
});

test('a report that moved nothing in a city is not carried to another, and unknown weather leaves no trace', async ({ page }) => {
  await visit(page);
  await set(page, 'Delhi', { code: 0, temperature: 39, condition: 'Clear sky' });
  await move(page, 'Delhi');
  await expect(page.locator('.sky')).toContainText('Clear sky, 39 °C in Delhi.');
  await move(page, 'Hyderabad');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('taste like?');
  await expect(page.getByRole('heading', { name: 'Find something good' })).toBeVisible();
  await expect(page.locator('.sky')).toHaveCount(0);
});

test('the site works when the weather cannot be read', async ({ page }) => {
  await page.route('**/api/weather', route => route.abort());
  await visit(page);
  await expect(page.locator('.disc .grid')).toBeVisible();
  await expect(page.locator('.sky')).toHaveCount(0);
});

test('Genie explains what the weather did, with the source for a report and without one for the person’s own word', async ({ page }) => {
  await visit(page);
  await ask(page, 'baarish ho rahi hai');
  const said = page.locator('.turn').last();
  await expect(said).toContainText('Aapne kaha baarish ho rahi hai');
  await expect(said).not.toContainText('Open-Meteo');
  await ask(page, 'something good for this weather');
  await expect(page.locator('.turn').last()).toContainText('You said it is raining');
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  await healthy(page);
  await shot(page, 'sky-answer-phone');
});
