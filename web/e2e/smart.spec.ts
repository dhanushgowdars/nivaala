import { expect, test } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

test('a repeat is reviewed first, the receipt says what was checked, and a surprise adds nothing', async ({ page }) => {
  await visit(page);
  await page.goto('/dish/masala-dosa');
  await page.locator('.kv').filter({ hasText: 'Udupi Corner' }).getByRole('button', { name: 'Add Masala Dosa, ₹120' }).click();
  await expect(page.locator('.ob b')).toBeVisible();
  const step = (await call(page, 'orders/preview', {})).body;
  const placed = (await call(page, 'orders', { confirmation_id: step.confirmation_id })).body.order;
  await page.goto('/orders/' + placed.order_id);
  await expect(page.getByRole('heading', { name: 'Safety receipt' })).toBeVisible();
  await expect(page.locator('.receipt')).toContainText('Prices, menus and limits may differ now');
  await healthy(page);
  await page.getByRole('button', { name: 'Order again' }).click();
  const dialog = page.getByRole('dialog', { name: 'Order again' });
  await expect(dialog.getByRole('checkbox')).toBeChecked();
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
  await healthy(page);
  await dialog.getByRole('button', { name: /^Add to my order/ }).click();
  await expect(page.locator('.dock')).toContainText('1 dish, ₹120');
  await call(page, 'cart/items', { operation: 'clear' });

  await ask(page, 'surprise me');
  await expect(page.locator('.turn').last().locator('.lead')).toBeVisible();
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
  await healthy(page);

  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Surprise me' })).toBeVisible();
  await fits(page);
  await page.goto('/orders/' + placed.order_id);
  await expect(page.getByRole('heading', { name: 'Safety receipt' })).toBeVisible();
  await fits(page);
});
