import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

// Phase 8A: limits that exclude each other, and the choice between them. The model is scripted, everything else is real.
const wants = 'masala dosa under 100 within 20 minutes';
const script = (page: Page, message = wants, search: object = { dish: 'masala dosa', max_price: 100, max_eta_minutes: 20 }) =>
  page.request.post('/__test/model/script', { data: { message, search, text: 'Here is what I found.' } });
const chooser = (page: Page) => page.getByRole('region', { name: 'Choose which limit gives way' });

test('each way out is a card with its real cost, and only a press moves a limit', async ({ page }) => {
  await visit(page, { diet: 'Vegetarian', avoid: ['Peanut'] });
  await script(page);
  await ask(page, wants);
  const ways = chooser(page);
  await expect(ways.locator('article')).toHaveCount(2);
  await expect(ways.locator('article').nth(0)).toContainText('Udupi Corner');
  await expect(ways.locator('article').nth(0)).toContainText('₹20 over your ₹100');
  await expect(ways.locator('article').nth(1)).toContainText('Dosa Point');
  await expect(ways.locator('article').nth(1)).toContainText(/\d+ min over your 20/);
  await expect(ways).toContainText(/Never changes here: Vegetarian, no peanuts? listed, ₹800 order limit in your profile/);
  // A dish beyond a limit has no Add button. The text beside the cards does not repeat them.
  await expect(ways.getByRole('button', { name: /^Add/ })).toHaveCount(0);
  await expect(page.locator('.turn').last().locator('.say').first()).not.toContainText('A. ');
  await healthy(page);
  await expect(page.locator('.taste')).toContainText('Under ₹100');

  // The page can be reloaded without losing the question.
  await page.reload();
  await expect(chooser(page).locator('article')).toHaveCount(2);
  await chooser(page).getByRole('button', { name: 'Raise the price limit to ₹120' }).click();
  const lead = page.locator('.turn').last().locator('.lead');
  await expect(lead.locator('h3')).toContainText('Masala Dosa');
  await expect(lead).toContainText('₹120');
  await expect(chooser(page)).toHaveCount(0);
  await expect(page.locator('.taste')).toContainText('Up to ₹120');
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
  await lead.getByRole('button', { name: /^Add/ }).click();
  await expect.poll(async () => (await call(page, 'cart')).body.cart.items.map((i: { unit_price: number }) => i.unit_price)).toEqual([120]);
  expect((await call(page, 'limits')).body.order.max_total, 'the amount chosen holds for the order').toBe(120);
  expect((await call(page, 'orders')).body.total).toBe(0);
});

test('a limit changed elsewhere makes the choice stale, and Genie shows it as it is now', async ({ page }) => {
  await visit(page);
  await script(page);
  await ask(page, wants);
  await expect(chooser(page)).toBeVisible();
  await call(page, 'limits', { max_total: 90 }, 'PATCH');
  await chooser(page).getByRole('button', { name: 'Raise the price limit to ₹120' }).click();
  await expect(page.locator('.turn').last()).toContainText('Something changed since I offered that');
  expect((await call(page, 'limits')).body.order.max_total).toBe(90);
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
});

test('a time limit has its own button', async ({ page }) => {
  await visit(page);
  const message = 'masala dosa within 20 minutes';
  await script(page, message, { dish: 'masala dosa', max_eta_minutes: 20 });
  await ask(page, message);
  await expect(page.locator('.taste')).toContainText('Within 20 min');
  const before = await page.locator('.turn').last().locator('h3').allTextContents();
  await page.getByRole('button', { name: 'Remove: Within 20 min' }).click();
  await expect(page.locator('.turn').last()).toContainText('no time limit any more');
  await expect(page.locator('.taste')).toHaveCount(0);
  expect((await page.locator('.turn').last().locator('h3').allTextContents()).length).toBeGreaterThan(before.length);
});

for (const width of [320, 768]) test(`the choices fit at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await visit(page);
  await script(page);
  await ask(page, wants);
  await expect(chooser(page)).toBeVisible();
  await fits(page);
});
