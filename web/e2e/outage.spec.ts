import { expect, test } from '@playwright/test';
import { ask, openOrder, visit } from './helpers.ts';

test('with the model down, Genie says so and ordering still works', async ({ page, request }) => {
  await visit(page);
  await request.post('/__test/model/down');
  try {
    // A plain wish is read by the code, which says so (8E.3A).
    await ask(page, 'something with paneer that my friends would enjoy');
    const said = page.locator('.turn').last();
    await expect(said).toContainText('The assistant is unavailable right now, so this comes straight from the menus.');
    await expect(said).toContainText(/Kadai Paneer is the closest match at ₹280/);
    await expect(said).not.toContainText('Here is what I found');
    await said.getByText(/What Genie did/).click();
    await said.getByRole('button', { name: 'Show technical details' }).click();
    await expect(said.locator('.parts')).toContainText('Asked, but it gave no usable answer, so Nivaala’s own rules read your message.');
    // What no rule reads is not guessed.
    await ask(page, 'is that a good idea?');
    await expect(page.locator('.turn').last()).toContainText(/unavailable right now\.\s*Nothing was ordered/);
    await page.locator('.next').getByRole('link', { name: 'Browse dishes' }).click();
    await page.locator('.card').filter({ hasText: 'Kadai Paneer' }).getByRole('link', { name: 'Kadai Paneer' }).click();
    await page.locator('.di').getByRole('button', { name: /^Add/ }).click();
    await openOrder(page);
    await page.locator('.rail').getByRole('link', { name: 'Check the order' }).click();
    await page.getByRole('button', { name: /^Place order/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your order is placed');
  } finally { await request.post('/__test/model/up'); }
});
