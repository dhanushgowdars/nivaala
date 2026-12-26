import { expect, test } from '@playwright/test';
import { call, fits, healthy, shot, visit } from './helpers.ts';

test('N-01, N-03: every feature is one press away, on a desktop and on a phone', async ({ page }) => {
  test.slow();
  // Colours are measured in their final state.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page);
  const main = page.getByRole('navigation', { name: 'Main', exact: true });
  await expect(main.getByRole('link')).toHaveText(['Home', 'Explore', 'Meal Planner', 'Group Orders', 'Genie', 'Orders']);
  const ways = page.getByRole('navigation', { name: 'What you can do' });
  await expect(ways.locator('b')).toHaveText(['Build a meal', 'Several kitchens', 'Order with friends', 'Smart repeat', 'Surprise me', 'Cheaper or faster']);
  await expect(page.locator('.same article').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await healthy(page);
  await shot(page, 'home');
  await ways.getByRole('link', { name: /^Several kitchens/ }).click();
  await expect(page.getByRole('radio', { name: /^Several kitchens/ })).toBeChecked();
  await expect(main.getByRole('link', { name: 'Meal Planner' })).toHaveAttribute('aria-current', 'page');
  await main.getByRole('link', { name: 'Group Orders' }).click();
  await expect(page.getByRole('heading', { name: 'Order with friends' })).toBeVisible();
  await page.getByLabel('Invitation link').fill('https://example.org/nothing');
  await page.getByRole('button', { name: 'Open the invitation' }).click();
  await expect(page.getByRole('alert')).toContainText('not an invitation link');
  await healthy(page);
  await shot(page, 'groups');
  await main.getByRole('link', { name: 'Genie' }).click();
  await expect(ways.locator('b')).toHaveCount(5);
  await healthy(page);
  await shot(page, 'genie-empty');
  await ways.getByRole('button', { name: /^Surprise me/ }).click();
  await expect(page.locator('.turn').last().locator('.me')).toContainText('Surprise me');
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/', '/planner', '/groups', '/genie']) { await page.goto(path); const bar = page.getByRole('navigation', { name: 'Main, mobile' }); await expect(bar.getByRole('link')).toHaveText(['Home', 'Explore', 'Planner', 'Groups', 'Genie', 'Orders']); await page.waitForLoadState('networkidle'); await healthy(page); await fits(page); await shot(page, 'phone' + path.replace('/', '-')); }
});

test('N-02: a meal is planned by a form, compared, kept in the address and put in the cart', async ({ page }) => {
  await visit(page);
  await page.goto('/planner');
  await page.getByLabel('People').fill('2');
  await page.getByRole('radio', { name: 'Dinner' }).check({ force: true });
  await page.getByLabel('Total budget').fill('700');
  await page.getByRole('radio', { name: /^One kitchen/ }).check({ force: true });
  await healthy(page);
  await page.getByRole('button', { name: 'Find meals' }).click();
  const plans = page.locator('.pcard'), asked = page.getByRole('list', { name: 'What you asked for' });
  await expect(plans.first()).toContainText('for the whole order');
  await expect(asked).toContainText('2 people');
  await healthy(page);
  await shot(page, 'planner-one');
  await page.reload();
  await expect(asked).toContainText('Up to ₹700');
  await expect(plans.first()).toBeVisible();
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
  await plans.first().getByRole('button', { name: /^Add to my order/ }).click();
  await expect(plans.first().getByRole('link', { name: 'Review and check out' })).toBeVisible();
  expect((await call(page, 'cart')).body.cart.items.length).toBeGreaterThan(0);
});

test('N-02: two foods from two kitchens become a plan to review, and the cart stays empty', async ({ page }) => {
  await visit(page);
  await page.goto('/planner?mode=several');
  await page.getByLabel(/^Must include these dishes/).fill('masala dosa, bhel puri');
  await page.getByLabel('People').fill('1');
  await page.getByRole('button', { name: 'Find meals' }).click();
  const first = page.locator('.pcard').first();
  await expect(first).toContainText('2 kitchens, 2 deliveries');
  await expect(first).toContainText('for 2 orders together');
  await healthy(page);
  await shot(page, 'planner-several');
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  await shot(page, 'planner-phone');
  await first.getByRole('button', { name: /^Review and order, ₹/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A meal from 2 kitchens');
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
  await page.goto('/planner');
  await expect(page.getByRole('region', { name: 'Meals from several kitchens' })).toBeVisible();
});
