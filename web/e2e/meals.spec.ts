import { expect, test } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

// Meals are put together by code, so no step is given to the scripted model here.
test('a whole meal is shown with its sum, changed by a dish and added as one', async ({ page }) => {
  await visit(page);
  await ask(page, 'A complete meal under ₹600');
  const meals = page.locator('.meal'), first = meals.first();
  await expect(first).toBeVisible();
  const lines = await first.locator('li .facts b').allTextContents(), total = await first.locator('.sum b').textContent();
  const rupees = (text: string | null) => Number(text!.replace(/[^\d.]/g, ''));
  expect(lines.reduce((all, x) => all + rupees(x), 0)).toBe(rupees(total));
  await expect(first).toContainText(`₹${600 - rupees(total)} left of`);
  await expect(first).toContainText('Why it fits:');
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
  const now = page.locator('.turn').last().locator('.meal');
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
  await page.locator('.meal').filter({ hasNotText: kitchen }).first().getByRole('button', { name: /^Add this meal/ }).click();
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
  await expect(page.locator('.meal').first()).toContainText('each');
  await expect(page.locator('.meal .spare').first()).toBeVisible();
  await expect(page.locator('.turn').last()).toContainText('Menus do not list portion sizes');
  await fits(page);
  await healthy(page);
  await page.screenshot({ path: process.env.MEAL_SHOTS ? process.env.MEAL_SHOTS + '/phone.png' : undefined, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: process.env.MEAL_SHOTS ? process.env.MEAL_SHOTS + '/wide.png' : undefined, fullPage: true });
});
