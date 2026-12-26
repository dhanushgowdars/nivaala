import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, shot, visit } from './helpers.ts';

// Phase 9D: what the owner found on the pages. The layouts are measured, because a picture alone does not fail.
const low = { width: 1534, height: 729 };
const order = async (page: Page, ...dishes: [string, number][]) => {
  for (const [dish_id, quantity] of dishes) expect((await call(page, 'cart/items', { dish_id, quantity })).status).toBeLessThan(300);
  const { confirmation_id } = (await call(page, 'orders/preview', {})).body;
  return (await call(page, 'orders', { confirmation_id })).body.order.order_id as string;
};
const box = async (page: Page, what: string) => (await page.locator(what).first().boundingBox())!;

test('U-17: the history has a place, a number, times, kitchen, city, kind and status for each order, and filters', async ({ page }) => {
  await page.setViewportSize(low);
  await visit(page);
  const off = await order(page, ['D9006', 1]);
  await call(page, `orders/${off}/cancel`, {});
  const came = await order(page, ['D9002', 2]);
  expect((await page.request.post(`/__test/order/${came}/ahead/200`)).ok()).toBe(true);
  await call(page, 'orders/' + came);
  await page.goto('/orders');
  const rows = page.locator('.hist article');
  await expect(rows).toHaveCount(2);
  for (const [id, end] of [[off, 'Cancelled'], [came, 'Delivered']] as const) {
    const row = page.locator('.hist article').filter({ hasText: id.slice(0, 8) });
    await expect(row).toContainText('Personal order');
    await expect(row).toContainText('Pune');
    await expect(row.locator('.hwhen')).toContainText(/Placed.*\d{1,2}:\d\d [ap]m/i);
    await expect(row.locator('.hwhen')).toContainText(new RegExp(end + '.*\\d{1,2}:\\d\\d', 'i'));
    await expect(row.locator('.hph img')).not.toHaveCount(0);
  }
  await expect(rows.first().locator('.gno')).toHaveText('1');
  await healthy(page);
  await shot(page, 'history');
  await page.getByRole('radio', { name: 'Cancelled' }).click();
  await expect(rows).toHaveCount(1);
  await expect(page).toHaveURL(/show=off/);
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  await healthy(page);
});

test('U-12, U-13: Genie shows each running order by its own number, and finds one by the short number of the page', async ({ page }) => {
  await visit(page);
  const one = await order(page, ['D9006', 1]), two = await order(page, ['D9002', 1]);
  await ask(page, 'where are my orders');
  const cards = page.locator('.turn').last().locator('.oc');
  await expect(cards).toHaveCount(2);
  await expect(page.locator('.turn').last()).toContainText('Here are your 2 orders');
  for (const id of [one, two]) {
    const card = cards.filter({ hasText: id.slice(0, 8) });
    await expect(card.getByRole('link', { name: 'Open order' })).toHaveAttribute('href', '/orders/' + id);
  }
  await healthy(page);
  await page.goto('/orders/' + one);
  await page.getByRole('button', { name: 'Ask Genie about it' }).click();
  await expect(page.locator('.doing')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('.turn').last().locator('.oc')).toHaveCount(1);
  await expect(page.locator('.turn').last().locator('.oc')).toContainText(one.slice(0, 8));
});

test('U-20: a safety receipt tells what was not set from what passed', async ({ page }) => {
  await visit(page);
  const id = await order(page, ['D9006', 1]);
  await page.goto('/orders/' + id);
  const row = (name: string) => page.locator('.receipt .checks li').filter({ has: page.getByRole('heading', { name: new RegExp('^' + name) }) });
  await expect(row('Diet')).toContainText('Not set');
  await expect(row('Declared allergens')).toContainText('Not set');
  await expect(row('Budget')).not.toContainText('Not set');
  await expect(row('Approval')).toHaveCount(1);
});

test('U-15: what is said to Genie stands in the middle of the screen, both ways', async ({ page }) => {
  await page.addInitScript(() => { class Quiet { start() { setTimeout(() => (this as unknown as { onstart?: () => void }).onstart?.(), 0); } stop() {} abort() {} } (window as unknown as Record<string, unknown>).webkitSpeechRecognition = Quiet; (window as unknown as Record<string, unknown>).SpeechRecognition = Quiet; });
  await visit(page);
  for (const view of [low, { width: 390, height: 844 }]) {
    await page.setViewportSize(view);
    await page.goto('/genie');
    await page.getByRole('button', { name: 'Speak instead' }).click();
    await expect(page.locator('.vo h2')).toHaveText('Listening');
    await page.waitForTimeout(600);
    const [mark, button] = [await box(page, '.vo .gm'), await box(page, '.vo .btn')];
    expect(Math.abs(mark.x + mark.width / 2 - view.width / 2)).toBeLessThan(9);
    expect(Math.abs((mark.y + button.y + button.height) / 2 - view.height / 2)).toBeLessThan(view.height * .08);
    await fits(page);
    await page.getByRole('button', { name: 'Close' }).click();
  }
});

test('U-16, U-19: on a low screen the chat can be written in, the summary keeps its button, and delivery stands beside the food', async ({ page }) => {
  await page.setViewportSize(low);
  await page.goto('/welcome');
  await call(page, 'auth/signup', { email: `low${Date.now()}@example.org`, password: 'a long test password', profile: { name: 'Meera', city: 'Pune', diet: 'nonveg', allergens: [], budget: 2000, address: 'Test lane 1' } });
  await page.goto('/group/new?kitchen=R901');
  await page.getByRole('button', { name: 'Start the group' }).click();
  await page.getByRole('tab', { name: 'Chat' }).click();
  const id = page.url().split('/').at(-1)!.split('?')[0];
  for (let i = 0; i < 9; i++) await call(page, `groups/${id}/messages`, { id: crypto.randomUUID(), text: 'Message ' + i });
  const log = page.locator('.glog');
  await expect(log).toContainText('Message 8', { timeout: 15_000 });
  const form = await box(page, '.gchat form');
  expect(form.y + form.height).toBeLessThanOrEqual(low.height);
  // Inside, the wheel moves the messages. A new one leaves somebody who reads further up where they are.
  await log.hover();
  await page.mouse.wheel(0, -400);
  await expect.poll(() => log.evaluate(e => e.scrollTop)).toBe(0);
  // Outside, it moves the page.
  await page.locator('.ghead').hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  const lock = await box(page, '.gside .btn.wide');
  expect(lock.y + lock.height).toBeLessThanOrEqual(low.height);
  await healthy(page);
  await call(page, 'cart/items', { dish_id: 'D9006' });
  await page.goto('/checkout');
  await expect(page.getByRole('button', { name: /^Place order/ })).toBeEnabled();
  const [food, trip] = [await box(page, '.co .what'), await box(page, '.co .trip')];
  expect(trip.x).toBeGreaterThan(food.x + food.width);
  await healthy(page);
  await shot(page, 'checkout-low');
});
