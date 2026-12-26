import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, shot, visit } from './helpers.ts';

const order = async (page: Page, ...dishes: [string, number][]) => {
  for (const [dish_id, quantity] of dishes) expect((await call(page, 'cart/items', { dish_id, quantity })).status).toBeLessThan(300);
  const { confirmation_id } = (await call(page, 'orders/preview', {})).body;
  return (await call(page, 'orders', { confirmation_id })).body.order.order_id as string;
};
test('O-01 to O-04: every order opens again, on its way, delivered or cancelled, with what was ordered and checked', async ({ page }) => {
  await visit(page);
  const cancelled = await order(page, ['D9006', 1]);
  expect((await call(page, `orders/${cancelled}/cancel`, {})).status).toBe(200);
  const running = await order(page, ['D9002', 2], ['D9004', 1]);
  await page.goto('/orders');
  await page.getByRole('link', { name: /Track order/ }).click();
  await expect(page).toHaveURL(new RegExp(running));
  const items = (await call(page, 'orders/' + running)).body.order.items as { name: string, quantity: number }[];
  for (const i of items) await expect(page.locator('.olines li').filter({ hasText: i.name })).toContainText(`${i.quantity} × ₹`);
  await expect(page.locator('.what')).toContainText('each');
  // The receipt is open, with every check it holds.
  const receipt = page.locator('.receipt');
  for (const name of ['Diet', 'Declared allergens', 'Budget', 'Prices', 'Kitchen', 'Whose order', 'Approval']) await expect(receipt.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(receipt).toContainText('Your own order, placed by you');
  await healthy(page);
  await shot(page, 'order');
  await page.reload();
  await expect(page.locator('.what')).toContainText(items[0]!.name);
  await page.getByRole('link', { name: 'All orders' }).click();
  await page.getByRole('link', { name: /^View details/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Order cancelled');
  const past = page.getByRole('list', { name: 'What happened' });
  await expect(past).toContainText('Placed');
  await expect(past).toContainText('Cancelled');
  await expect(receipt.getByRole('heading', { name: 'Budget', exact: true })).toBeVisible();
  await healthy(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  await page.goto('/orders');
  await fits(page);
  await healthy(page);
  await shot(page, 'orders-phone');
});

test('V-05: an address that names another city stays marked after the person kept it', async ({ page }) => {
  await visit(page);
  await call(page, 'profile', { city: 'Mumbai' }, 'PATCH');
  const address = '12 Sample Lane, Mysuru';
  expect((await call(page, 'profile', { address }, 'PATCH')).body.code).toBe('address_city');
  expect((await call(page, 'profile', { address, address_confirmed: true }, 'PATCH')).status).toBe(200);
  await page.goto('/');
  const place = page.locator('.loc');
  await expect(place).toContainText('Mumbai');
  await expect(place).toContainText('Names Mysuru: 12 Sample Lane');
  await place.click();
  const box = page.getByRole('dialog');
  await expect(box).toContainText('You confirmed that it is in Mumbai. Nivaala does not deliver in Mysuru.');
  await expect(box).toContainText('Nivaala cannot look an address up');
  await healthy(page);
  await box.getByLabel('Address').fill('12 Sample Lane, Mumbai');
  await box.getByRole('button', { name: 'Deliver here' }).click();
  await expect(place).toContainText('12 Sample Lane, Mumbai');
});

test('V-04: a thali has a picture of its own among the kinds of dish', async ({ page }) => {
  await visit(page);
  await page.goto('/explore');
  await expect(page.getByRole('navigation', { name: 'Kinds of dish' }).getByRole('button', { name: 'Thali' }).locator('svg')).toBeVisible();
  await page.goto('/explore?cuisine=Thali');
  await expect(page.locator('.xh svg').first()).toBeVisible();
  await fits(page);
  await shot(page, 'thali');
});

test('C-10, C-11: two kitchens stand side by side on a desktop and one below the other on a phone, with each amount named', async ({ page }) => {
  await visit(page);
  await ask(page, 'I want idli and gulab jamun from two different kitchens under ₹600');
  const plan = page.getByRole('region', { name: 'Plan 1', exact: true }), card = (n: number) => plan.locator('.kpart').nth(n);
  await expect(plan).toContainText('for 2 orders together');
  for (const n of [0, 1]) await expect(card(n).locator('.ksum')).toHaveText(/^₹\d/);
  const at = async () => [(await card(0).boundingBox())!, (await card(1).boundingBox())!] as const;
  // The cards say it, so it is not written a second time above them.
  await expect(page.locator('.turn').last().locator('.say').getByText('Idli Sambar')).toHaveCount(0);
  let [a, b] = await at();
  expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  expect(b.x).toBeGreaterThan(a.x + a.width - 1);
  await expect(page.locator('.turn').last()).not.toContainText(/\*\*|undefined|NaN/);
  await healthy(page);
  await shot(page, 'plans-side');
  await page.setViewportSize({ width: 360, height: 740 });
  [a, b] = await at();
  expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  await fits(page);
  // One dish is an item, not something put together.
  await ask(page, 'masala dosa');
  await expect(page.locator('.turn').last()).not.toContainText(/together/i);
});
