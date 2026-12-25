import { expect, test } from '@playwright/test';
import { ask, openOrder, visit } from './helpers.ts';

test('with the model down, Genie says so and ordering still works', async ({ page, request }) => {
  await visit(page);
  await request.post('/__test/model/down');
  try {
    await ask(page, 'something with paneer that my friends would enjoy');
    await expect(page.locator('.say')).toContainText(/unavailable/i);
    await page.locator('.next').getByRole('link', { name: 'Browse dishes' }).click();
    await page.locator('.card').filter({ hasText: 'Kadai Paneer' }).getByRole('link', { name: 'Kadai Paneer' }).click();
    await page.locator('.di').getByRole('button', { name: /^Add/ }).click();
    await openOrder(page);
    await page.locator('.rail').getByRole('link', { name: 'Check the order' }).click();
    await page.getByRole('button', { name: /^Place order/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your order is placed');
  } finally { await request.post('/__test/model/up'); }
});
