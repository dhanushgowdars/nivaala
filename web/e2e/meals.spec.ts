import { expect, test } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

// Meals are put together by code, so no step is given to the scripted model here.
test('a whole meal is shown with its sum, changed by a dish and added as one', async ({ page }) => {
  await visit(page);
  await ask(page, 'A complete meal under ₹600');
  const meals = page.locator('.turn').last().locator('.pcard'), first = meals.first();
  await expect(first).toBeVisible();
  const lines = await first.locator('li .facts > b').allTextContents(), total = await first.locator('.pprice b').textContent();
  const rupees = (text: string | null) => Number(text!.replace(/[^\d.]/g, ''));
  expect(lines.reduce((all, x) => all + rupees(x), 0)).toBe(rupees(total));
  await expect(first).toContainText(`₹${600 - rupees(total)} left of`);
  // A reason only where one sets a meal apart (8E.3A).
  await expect(page.locator('.pcard .best').first()).toHaveText(/^(?:Recommended|Lowest total|Arrives soonest)$/);
  // The cards say it, so the text above does not repeat it.
  await expect(page.locator('.turn').last().locator('.it')).not.toContainText(': total ₹');
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
  await healthy(page);
  await fits(page);
  const pair = meals.filter({ has: page.locator('li:nth-child(2)') }).first();
  const gone = (await pair.locator('li h4').last().textContent())!.replace(/^\d+ × /, '');
  await pair.getByRole('button', { name: `Remove ${gone}` }).click();
  await expect(page.locator('.turn')).toHaveCount(2);
  await expect(page.locator('.doing')).toHaveCount(0);
  const now = page.locator('.turn').last().locator('.pcard');
  await expect(now).toHaveCount(1);
  await expect(now.locator('li')).toHaveCount(1);
  // An older answer can be read and no longer pressed.
  await expect(page.locator('.turn').first().getByRole('button', { name: /^(?:Add this meal|Replace|Remove)/ })).toHaveCount(0);
  await now.getByRole('button', { name: /^Add this meal/ }).click();
  await expect(page.locator('.bill.now')).toBeVisible();
  const { cart } = (await call(page, 'cart')).body;
  expect([cart.items.length, cart.version]).toEqual([1, 1]);
  expect((await call(page, 'orders')).body.orders).toEqual([]);
});

test('food of another kitchen is only given up after a yes', async ({ page }) => {
  await visit(page);
  await call(page, 'cart/items', { dish_id: 'D9006' });
  await ask(page, 'a complete meal');
  const kitchen = (await call(page, 'cart')).body.cart.items[0].restaurant_name;
  await page.locator('.pcard').filter({ hasNotText: kitchen }).first().getByRole('button', { name: /^Add this meal/ }).click();
  await expect(page.getByRole('button', { name: 'Yes, start a new order' })).toBeVisible();
  expect((await call(page, 'cart')).body.cart.items[0].dish_id).toBe('D9006');
  await healthy(page);
  await page.getByRole('button', { name: 'Yes, start a new order' }).click();
  await expect(page.locator('.bill.now')).toBeVisible();
  expect((await call(page, 'cart')).body.cart.items.some((i: { dish_id: string }) => i.dish_id === 'D9006')).toBe(false);
});

test('meals fit a phone and the small panel', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await visit(page);
  await ask(page, 'dinner for two');
  await expect(page.locator('.pcard').first()).toContainText('each');
  await expect(page.locator('.pcard').first()).toContainText(/left of ₹\d/);
  await expect(page.locator('.turn').last()).toContainText('Menus do not list portion sizes');
  await fits(page);
  await healthy(page);
  await page.screenshot({ path: process.env.MEAL_SHOTS ? process.env.MEAL_SHOTS + '/phone.png' : undefined, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: process.env.MEAL_SHOTS ? process.env.MEAL_SHOTS + '/wide.png' : undefined, fullPage: true });
});

test('the meals stand between what Genie says first and its question, and the record tells who did what', async ({ page }) => {
  await visit(page);
  await ask(page, 'A complete meal under ₹500');
  const said = page.locator('.turn').last();
  await expect(said.locator('.pcard').first()).toBeVisible();
  const order = await said.evaluate(turn => { const all = [...turn.querySelectorAll('*')], at = (test: RegExp) => all.findIndex(e => !e.children.length && test.test(e.textContent ?? '')); return [at(/^Here (?:is|are) /), all.findIndex(e => e.matches('.pcard')), at(/shall I add|Shall I add/i)]; });
  expect(order[0]).toBeGreaterThan(-1);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  await said.getByText(/What Genie did/).click();
  const parts = said.locator('.parts');
  await expect(parts).toContainText('Read by Nivaala’s own rules.');
  await said.getByRole('button', { name: 'Show technical details' }).click();
  await expect(parts).toContainText('Not used. Nivaala’s own rules read your message.');
  await expect(parts).toContainText(/Meals put together from \d+ dish/);
  await expect(parts).toContainText('Checked by code');
  await healthy(page);
});

test('the short tour starts as a guest and its steps are real messages', async ({ page }) => {
  await page.goto('/welcome');
  await expect(page.getByRole('link', { name: 'Take the short tour' })).toBeVisible();
  await visit(page);
  await page.goto('/tour');
  await expect(page.getByRole('heading', { name: 'Nivaala in five steps' })).toBeVisible();
  await healthy(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  await page.getByRole('button', { name: 'A complete meal under ₹500' }).click();
  await expect(page).toHaveURL(/genie/);
  await expect(page.locator('.pcard').first()).toBeVisible();
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
});
