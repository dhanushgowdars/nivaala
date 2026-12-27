import { expect, test } from '@playwright/test';
import { ask, call, healthy, visit } from './helpers.ts';

// Questions that are not about food. The model is scripted, everything else is real.
test('a question about something else is turned down, and the order waits exactly as before', async ({ page }) => {
  await visit(page);
  await ask(page, 'show me masala dosa');
  await page.locator('.turn').last().locator('.lead').getByRole('button', { name: /^Add/ }).click();
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  await ask(page, 'order it');
  const place = page.locator('.bill').getByRole('button', { name: /^Place order for/ });
  await expect(place).toBeVisible();
  const cart = (await call(page, 'cart')).body.cart;

  for (const question of ['Who is the prime minister of India?', 'ek joke sunao']) {
    await ask(page, question);
    const turn = page.locator('.turn').last();
    await expect(turn).toContainText(/only help with food and orders|sirf khane aur orders/);
    if (await turn.locator('.trace').count()) { await turn.locator('.trace summary').click(); const more = turn.getByRole('button', { name: 'Show technical details' }); if (await more.count()) await more.click(); }
    await expect(turn.locator('.trace code').filter({ hasNotText: 'view_cart' })).toHaveCount(0);
    await expect(place).toHaveCount(1);
  }
  expect((await call(page, 'cart')).body.cart).toEqual(cart);
  expect((await call(page, 'orders')).body.total).toBe(0);
  await healthy(page);
  // It is still there after a reload, and only the button places it.
  await page.reload();
  await place.click();
  await expect(page.locator('.oc')).toContainText('Your order is placed');
  expect((await call(page, 'orders')).body.total).toBe(1);
});

test('the food in a mixed message is served, and the choice between limits survives an interruption', async ({ page }) => {
  await visit(page, { diet: 'Vegetarian' });
  await page.request.post('/__test/model/script', { data: { message: 'show me masala dosa under 100 within 20 minutes', search: { dish: 'masala dosa', max_price: 100, max_eta_minutes: 20 }, text: 'Here is what I found.' } });
  await ask(page, 'Tell me a joke. Then show me masala dosa under 100 within 20 minutes');
  await expect(page.locator('.turn').last()).toContainText('I can only help with food here, so I left the rest out.');
  const ways = page.getByRole('region', { name: 'Choose which limit gives way' });
  await expect(ways.locator('article')).toHaveCount(2);
  await ask(page, 'What is the capital of France?');
  await expect(page.locator('.turn').last()).toContainText('I can only help with food and orders here.');
  await expect(ways.locator('article')).toHaveCount(2);
  await expect(page.locator('.turn').last().locator('.say').first()).not.toContainText('A. ');
  await expect(page.locator('.taste')).toContainText('Under ₹100');
  await ways.getByRole('button', { name: 'Raise the price limit to ₹120' }).click();
  await expect(page.locator('.turn').last().locator('.lead')).toContainText('₹120');
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
});
