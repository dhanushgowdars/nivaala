import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

// Phase 8B: an order followed inside the conversation. The steps are the server's own, only moved ahead in time.
const ahead = (page: Page, id: string, seconds: number) => page.request.post(`/__test/order/${id}/ahead/${seconds}`);
const streams = async (page: Page, id: string) => (await (await page.request.get('/__test/order/' + id)).json()) as { opened: number, open: number, seen: (string | null)[] };
const card = (page: Page) => page.locator('.oc');
const title = (page: Page) => card(page).getByRole('status');
/** The first dish on the menu, ordered in the conversation. */
async function buy(page: Page) {
  const { body } = await call(page, 'dishes?city=Pune&limit=1');
  await call(page, 'cart/items', { dish_id: body.items[0].dish.id });
  await ask(page, 'checkout');
  await page.getByRole('button', { name: /^Place order for/ }).click();
  await expect(title(page)).toHaveText('Your order is placed');
  return (await call(page, 'orders')).body.orders[0].order_id as string;
}
/** What the page asks the server from now on. */
const requests = (page: Page) => { const all: string[] = []; page.on('request', r => { const path = new URL(r.url()).pathname; if (path.startsWith('/api/')) all.push(`${r.method()} ${path}`); }); return all; };

test('every step appears by itself, on one card and one connection, and then it is quiet', async ({ page }) => {
  await visit(page);
  const id = await buy(page), asked = requests(page), turns = await page.locator('.turn').count();
  await expect(card(page)).toContainText('Orders are simulated. The steps play in about 90 seconds in all.');
  await expect(page.locator('.turn').last()).toContainText('Status PLACED');
  await healthy(page);
  for (const [seconds, words] of [[15, 'The kitchen has your order'], [20, 'Being cooked now'], [25, 'On the way to you'], [30, 'Delivered']] as const) {
    await ahead(page, id, seconds);
    await expect(title(page)).toHaveText(words);
    await expect(card(page)).toHaveCount(1);
    await expect(page.locator('.turn').last()).not.toContainText('Status PLACED');
    await expect(card(page).getByRole('button', { name: 'Cancel this order' })).toHaveCount(words === 'The kitchen has your order' ? 1 : 0);
  }
  expect(await page.locator('.turn').count()).toBe(turns);
  expect(asked.filter(r => r.startsWith('POST'))).toEqual([]);
  await expect.poll(async () => (await streams(page, id)).open).toBe(0);
  const { opened } = await streams(page, id), after = asked.length;
  await page.waitForTimeout(5000);
  expect([(await streams(page, id)).opened, asked.slice(after).filter(r => r.includes(id))]).toEqual([opened, []]);
});

test('asking about the order moves the card, and never shows it twice', async ({ page }) => {
  await visit(page);
  const id = await buy(page);
  await ask(page, 'where is my order');
  await expect(card(page)).toHaveCount(1);
  await expect(page.locator('.turn').last().locator('.oc')).toHaveCount(1);
  await expect.poll(async () => (await streams(page, id)).open).toBe(1);
  await ahead(page, id, 36);
  await expect(title(page)).toHaveText('Being cooked now');
  await expect(page.locator('.turn').last()).not.toContainText('is PLACED');
});

test('a lost connection and a reload both come back to the order as it is', async ({ page }) => {
  await visit(page);
  const id = await buy(page), turns = await page.locator('.turn').count();
  await page.request.post(`/__test/order/${id}/cut`);
  await ahead(page, id, 16);
  await expect(title(page)).toHaveText('The kitchen has your order', { timeout: 12_000 });
  await expect.poll(async () => (await streams(page, id)).seen, { timeout: 12_000 }).toContain('PLACED');
  await ahead(page, id, 45);
  await expect(title(page)).toHaveText('On the way to you');
  await page.reload();
  await expect(title(page)).toHaveText('On the way to you');
  await expect(card(page)).toHaveCount(1);
  expect(await page.locator('.turn').count()).toBe(turns);
  await ahead(page, id, 30);
  await expect(title(page)).toHaveText('Delivered');
  const { opened } = await streams(page, id);
  await page.reload();
  await expect(title(page)).toHaveText('Delivered');
  expect((await streams(page, id)).opened, 'a finished order is read once and not followed').toBe(opened);
  expect((await call(page, 'orders')).body.total).toBe(1);
});

test('cancelling from the card and by message, with the next order left alone', async ({ page }) => {
  await visit(page);
  const first = await buy(page);
  const { body } = await call(page, 'dishes?city=Pune&limit=1');
  await call(page, 'cart/items', { dish_id: body.items[0].dish.id });
  await card(page).getByRole('button', { name: 'Cancel this order' }).click();
  await expect(title(page)).toHaveText('Order cancelled');
  await expect(card(page)).toContainText('nothing was on its way');
  await expect.poll(async () => (await streams(page, first)).open).toBe(0);
  expect((await call(page, 'cart')).body.cart.items).toHaveLength(1);
  await ask(page, 'checkout');
  await page.getByRole('button', { name: /^Place order for/ }).click();
  // The first order has ended and the talk went on, so it is one line now.
  await expect(card(page)).toHaveCount(1);
  await expect(page.locator('.ocp')).toContainText('Order cancelled');
  await ask(page, 'cancel my order');
  await expect(card(page)).toHaveCount(1);
  await expect(card(page).getByRole('status')).toHaveText('Order cancelled');
  expect((await call(page, 'orders')).body.orders.map((o: { status: string }) => o.status)).toEqual(['CANCELLED', 'CANCELLED']);
});

test('an order placed at checkout is followed in Genie too, and leaves with the person', async ({ page }) => {
  await visit(page);
  const { body } = await call(page, 'dishes?city=Pune&limit=1');
  await call(page, 'cart/items', { dish_id: body.items[0].dish.id });
  const { confirmation_id } = (await call(page, 'orders/preview', {})).body;
  const { order } = (await call(page, 'orders', { confirmation_id })).body;
  await page.goto('/genie');
  await expect(title(page)).toHaveText('Your order is placed');
  await expect(page.locator('.starters button').first()).toBeVisible();
  await fits(page);
  await ahead(page, order.order_id, 91);
  await expect(title(page)).toHaveText('Delivered');
  // Someone else in the same browser sees nothing of it.
  await page.context().clearCookies();
  await visit(page);
  await page.goto('/genie');
  await expect(page.locator('.starters button').first()).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  expect((await call(page, 'orders/' + order.order_id)).status).toBe(404);
});

test('the card fits a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await visit(page);
  await buy(page);
  await fits(page);
  await healthy(page);
});
