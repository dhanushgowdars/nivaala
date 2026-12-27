import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

// The weather is set by the test, for cities no other test uses. The real provider is never asked here.
const set = (page: Page, city: string, weather: object = {}) => page.request.post('/__test/weather', { data: { city, ...weather } });
const move = async (page: Page, city: string) => { await call(page, 'profile', { city }, 'PATCH'); await page.goto('/'); };
const shot = (page: Page, name: string) => process.env.SKY_SHOTS ? page.screenshot({ path: `${process.env.SKY_SHOTS}/${name}.png`, fullPage: true }) : undefined;

test('V-02, V-03: a card on Home and a line in Genie tell the weather with its source, and the credits have the licence, on every width', async ({ page }) => {
  await visit(page);
  // Not known is said, and no number is made up.
  await expect(page.locator('.wcard')).toContainText('No weather for Pune right now');
  await expect(page.locator('.wcard')).not.toContainText('°C');
  await set(page, 'Chennai', { code: 63, temperature: 27.6, condition: 'Rain' });
  await move(page, 'Chennai');
  const line = page.locator('.wcard');
  await expect(line).toContainText('28 °C');
  await expect(line).toContainText('Rain in Chennai');
  await expect(line).toContainText('Hot and fried food comes a little higher');
  await expect(line).toContainText(/As of \d/);
  await expect(line.getByRole('link', { name: 'Open-Meteo.com' })).toHaveAttribute('href', 'https://open-meteo.com/');
  await expect(line.getByRole('link', { name: 'Credits' })).toHaveAttribute('href', '/credits.html#weather');
  await healthy(page);
  await shot(page, 'sky-home');
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(line).toBeVisible();
  await fits(page);
  await shot(page, 'sky-home-phone');
  await page.goto('/genie');
  await expect(page.locator('.sky')).toContainText('Rain, 28 °C in Chennai.');
  await expect(page.locator('.sky').getByRole('link', { name: 'Open-Meteo.com' })).toBeVisible();
  await fits(page);
  await healthy(page);
  await shot(page, 'sky-genie-phone');
  await page.goto('/credits.html#weather');
  await expect(page.getByRole('main')).toContainText('CC BY 4.0');
  await expect(page.getByRole('main')).toContainText('rounded to whole degrees');
  await healthy(page);
});

test('a report that moved nothing in a city is not carried to another, and unknown weather is said to be unknown', async ({ page }) => {
  await visit(page);
  await set(page, 'Delhi', { code: 0, temperature: 39, condition: 'Clear sky' });
  await move(page, 'Delhi');
  await expect(page.locator('.wcard')).toContainText('Clear sky in Delhi');
  await move(page, 'Hyderabad');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What are you craving today?');
  await expect(page.getByRole('heading', { name: 'Find something good' })).toBeVisible();
  await expect(page.locator('.wcard')).toContainText('No weather for Hyderabad right now');
  await expect(page.locator('.wcard')).not.toContainText(/39|Delhi/);
});

test('the site works when the weather cannot be read', async ({ page }) => {
  await page.route('**/api/weather', route => route.abort());
  await visit(page);
  await expect(page.locator('.disc .grid')).toBeVisible();
  await expect(page.locator('.wcard')).toContainText('Suggestions follow the time of day');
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
  // The message box lies over whatever is scrolled behind it, so the size of links is measured at the end of the page.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await healthy(page);
  await shot(page, 'sky-answer-phone');
});

test('the first list on Home follows the weather, says what moved, and nothing when it is unknown', async ({ page }) => {
  // One in the afternoon, and a report for this page only: Pune is where all other tests eat.
  await page.clock.setFixedTime(new Date('2026-12-25T13:00:00+05:30'));
  let weather: object | null = null;
  await page.route('**/api/weather', route => route.fulfill({ json: { city: 'Pune', weather } }));
  await visit(page);
  const note = page.locator('.disc .note'), names = () => page.locator('.disc .grid h3').allTextContents();
  await expect(note).toHaveText('Usual choices for lunch come first.');
  const calm = await names();
  weather = { city: 'Pune', sky: 'rainy', condition: 'Rain', temperature: 24, precipitation: 2, observed_at: '2026-12-25T07:15:00.000Z', valid_until: '2026-12-25T08:00:00.000Z',
    source: { name: 'Open-Meteo', url: 'https://open-meteo.com/', licence: 'CC BY 4.0', licence_url: 'https://creativecommons.org/licenses/by/4.0/' } };
  await page.reload();
  await expect(note).toContainText(/ (?:is|are) higher because it is raining\./);
  await expect(page.locator('.wcard')).toContainText('Open-Meteo.com');
  const wet = await names(), said = (await note.textContent())!, moved = wet.filter(name => said.includes(name));
  expect(moved.length).toBeGreaterThan(0);
  for (const name of moved) expect(calm.includes(name) ? wet.indexOf(name) < calm.indexOf(name) : true, name).toBe(true);
  expect(new Set(wet).size).toBe(wet.length);
  await healthy(page);
  await shot(page, 'sky-home-list');
});
