import { expect, test } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

test('one portion is replaced from the card, and nothing there can add a dish beside it', async ({ page }) => {
  await visit(page);
  await ask(page, 'masala dosa');
  const dish = (await call(page, 'chats')).body, lines = async () => (await call(page, 'cart')).body.cart.items.map((i: any) => [i.name, i.quantity]);
  expect(dish).toBeTruthy();
  await page.locator('.turn').last().getByRole('button', { name: /^Add Masala Dosa/ }).first().click();
  await expect.poll(async () => (await lines()).length).toBe(1);
  const [line] = (await call(page, 'cart')).body.cart.items;
  await call(page, 'cart/items', { operation: 'set', dish_id: line.dish_id, quantity: 2 });
  await ask(page, 'replace one of the dosas with something else');
  const turn = page.locator('.turn').last(), buttons = turn.getByRole('button', { name: /^Replace 1 × Masala Dosa.* with 1 × / });
  await expect(turn).toContainText(/The other 1 × Masala Dosa.* stays\.\s+Nothing has changed yet\./);
  await expect(buttons.first()).toBeVisible();
  await expect(turn.getByRole('button', { name: /^Add / })).toHaveCount(0);
  // A row half behind the message box is measured as too small, so the whole answer is in view first.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await healthy(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  expect(await lines()).toEqual([[line.name, 2]]);
  const name = (await buttons.first().getAttribute('aria-label'))!.split(' with 1 × ')[1]!;
  await buttons.first().click();
  // The live order shows both at once, and the old offer cannot be pressed again.
  await expect.poll(async () => (await lines()).sort()).toEqual([[line.name, 1], [name, 1]].sort());
  await expect(page.locator('.turn').last().getByRole('region', { name: 'Your order now' })).toContainText(name);
  await expect(page.getByRole('button', { name: /^Replace 1 × / })).toHaveCount(0);
});
