import { expect, test } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

test('dishes are listed by what they are and kitchens by what they call themselves', async ({ page }) => {
  await visit(page);
  // No dessert kitchen exists here, and a street food kitchen makes a dessert.
  await page.goto('/explore?cuisine=Desserts');
  await expect(page.locator('.card h3')).toHaveText(['Gulab Jamun']);
  await page.getByRole('button', { name: 'Kitchens', exact: true }).click();
  await expect(page.locator('.none')).toContainText('No Desserts kitchens in Pune');
  await page.goto('/explore?cuisine=Seafood');
  await expect(page.locator('.none')).toContainText('No Seafood dishes in Pune');
  await page.goto('/explore?suits=filling');
  await expect(page.locator('.card').first()).toBeVisible();
  await expect(page.locator('.card h3').filter({ hasText: /Gulab|Bhel|Vada/ })).toHaveCount(0);
  await expect(page.getByLabel('Meal', { exact: true })).toHaveValue('filling');
  // Nothing is made up to fill a rating nobody has.
  await page.goto('/explore?min_rating=4.9');
  await expect(page.locator('.none')).toContainText('Nothing matches all of that');
  await expect(page.locator('.none')).toContainText('Kitchen rated 4.9+');
  await healthy(page);
  await fits(page);
});

test('a refused dish shows the amounts and a way to review the budget, and changes nothing', async ({ page }) => {
  await visit(page, { budget: 300 });
  await call(page, 'cart/items', { dish_id: 'D9012' });
  await page.goto('/restaurant/R903');
  await page.locator('.mg').filter({ hasText: 'Dal Makhani' }).getByRole('button', { name: /^Add/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.sums')).toHaveText(/Your order now₹280With this change₹520Your limit₹300Over by₹220/);
  await dialog.getByRole('button', { name: /Review budget/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Up to ₹300 an order');
  expect((await call(page, 'cart')).body.cart.total).toBe(280);
});

test('looking around under an amount does not narrow the rest of the site', async ({ page }) => {
  await visit(page);
  await page.goto('/explore');
  await expect(page.locator('.card').first()).toBeVisible();
  const all = await page.locator('.card').count();
  await ask(page, 'Something spicy within ₹150');
  await expect(page.locator('.taste')).toContainText('Up to ₹150, this chat only');
  await page.goto('/explore');
  await expect(page.locator('.card')).toHaveCount(all);
});

test('an answer from another city can be read and not used', async ({ page }) => {
  await visit(page);
  await ask(page, 'I want something spicy within ₹300');
  await expect(page.locator('.lead')).toBeVisible();
  await call(page, 'profile', { city: 'Delhi' }, 'PATCH');
  await page.reload();
  const turn = page.locator('.turn').first();
  await expect(turn).toContainText('because you order in Delhi now');
  await expect(turn.locator('.pdishes li').first()).toBeVisible();
  await expect(turn.getByRole('button', { name: /^Add/ })).toHaveCount(0);
  await expect(turn.locator('.pdishes a')).toHaveCount(0);
  await healthy(page);
  await turn.getByRole('button', { name: 'Find similar meals in Delhi' }).click();
  await expect(page.locator('.turn').last().locator('.me')).toContainText('I want something spicy within ₹300');
  await expect(page.locator('.turn').last()).toContainText('Delhi');
});

test('the next person on this device finds nothing of the last one, in any tab', async ({ page, context }) => {
  await visit(page);
  await page.goto('/dish/masala-dosa');
  await expect(page.locator('.dt')).toBeVisible();
  await call(page, 'cart/items', { dish_id: 'D9001' });
  await ask(page, 'I want something spicy within ₹300');
  const old = await page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('nivaala.seen:')));
  expect(old).toHaveLength(1);
  // Someone else starts in a second tab, which shares the sign-in.
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate(() => fetch('/api/auth/logout', { method: 'POST', headers: { 'X-Nivaala': '1', 'Content-Type': 'application/json' }, body: '{}' }));
  await visit(other);
  await page.bringToFront();
  await expect(page.locator('.turn')).toHaveCount(0);
  await expect(page.getByText('Your conversations will be listed here.')).toBeVisible();
  await expect(page.locator('.ob b')).toHaveCount(0);
  for (const p of [page, other]) expect((await call(p, 'cart')).body.cart.items).toEqual([]);
});
