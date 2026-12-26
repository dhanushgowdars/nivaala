import { expect, test } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

test('several kitchens are compared, nothing is added by comparing, and one kitchen is added at a time', async ({ page }) => {
  await visit(page);
  await ask(page, 'masala dosa and bhel puri from different kitchens');
  const plans = page.locator('.turn').last().locator('.plan');
  await expect(plans.first().getByRole('heading', { name: 'Recommended' })).toBeVisible();
  await expect(plans.first()).toContainText('left of ₹800');
  await expect(plans.first()).toContainText('an estimate');
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
  await healthy(page);
  await plans.first().getByRole('button', { name: /^Add from/ }).first().click();
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  expect((await call(page, 'orders')).body.total).toBe(0);
  await page.setViewportSize({ width: 360, height: 780 });
  await ask(page, 'masala dosa and bhel puri from different kitchens');
  await expect(page.locator('.turn').last().locator('.plan').first()).toBeVisible();
  await fits(page);
  await healthy(page);
});
