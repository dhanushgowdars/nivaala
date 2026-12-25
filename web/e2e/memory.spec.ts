import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

/** A real order through preview and placement. Only its clock is moved. */
async function delivered(page: Page, dish_id: string) {
  const added = await call(page, 'cart/items', { dish_id, quantity: 1 });
  expect(added.status, JSON.stringify([dish_id, added.body])).toBeLessThan(300);
  const { confirmation_id } = (await call(page, 'orders/preview', {})).body;
  const placed = await call(page, 'orders', { confirmation_id });
  expect(placed.status).toBeLessThan(300);
  await page.request.post(`/__test/order/${placed.body.order.order_id}/ahead/100`);
}
const wish = 'show me dinner for this evening';

test('Genie says when past orders count, and the person can see, stop and clear it', async ({ page }) => {
  await visit(page);
  const plan = { message: wish, search: {}, text: '' };
  await page.request.post('/__test/model/script', { data: plan });
  await ask(page, wish);
  const turn = page.locator('.turn').last();
  await expect(turn.locator('.lead')).toBeVisible();
  await expect(turn).not.toContainText('delivered orders');
  // Without a past, the kitchen with the best rating leads.
  await expect(turn.locator('.lead')).not.toContainText('Dosa');
  await page.goto('/profile');
  const box = page.getByRole('region', { name: 'What Genie remembers' });
  await expect(box).toContainText('Nothing yet');
  for (let i = 0; i < 2; i++) await delivered(page, 'D9001');
  await page.reload();
  await expect(box.locator('li').first()).toContainText('2 of 2 delivered orders');
  await expect(box).toContainText('South Indian');
  await healthy(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await ask(page, wish);
  const why = turn.getByText(/^Of your last 2 delivered orders, 2 were South Indian/);
  await expect(why).toHaveCount(1);
  await expect(turn.locator('.lead')).toContainText('Dosa');
  // Said before the dishes, where it is read first.
  expect((await why.boundingBox())!.y).toBeLessThan((await turn.locator('.lead').boundingBox())!.y);
  // The bar for typing stays over the list, so the end of the page is measured, where nothing lies under it.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await healthy(page);
  await page.reload();
  await expect(why).toHaveCount(1);
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
  expect((await call(page, 'orders')).body.total).toBe(2);
  await page.goto('/');
  await expect(page.getByText('Your usual')).toBeVisible();

  await page.goto('/profile');
  await box.getByRole('checkbox').uncheck();
  await expect(box.locator('li')).toHaveCount(0);
  await ask(page, wish);
  await expect(turn.locator('.lead')).toBeVisible();
  await expect(turn).not.toContainText('delivered orders');
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Your usual')).toHaveCount(0);

  await page.goto('/profile');
  await box.getByRole('checkbox').check();
  await expect(box.locator('li').first()).toBeVisible();
  await box.getByRole('button', { name: 'Clear what it learned' }).click();
  await healthy(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Clear it' }).click();
  await expect(box).toContainText('Nothing yet');
  await page.reload();
  await expect(box).toContainText('Nothing yet');
  expect((await call(page, 'orders')).body.total).toBe(2);
});
