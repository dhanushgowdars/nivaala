import { expect, test } from '@playwright/test';
import { ask, call, fits, healthy, shot, visit } from './helpers.ts';

// Phase 9C: what the owner found while using the site, each as it is used.
test('without a street nothing is placed: the checkout and Genie ask for it, and go on once it is there', async ({ page }) => {
  await visit(page, { address: null });
  await call(page, 'cart/items', { dish_id: 'D9001', quantity: 1 });
  // The page is not the guard. The server is.
  const direct = await call(page, 'orders/preview', {});
  expect([direct.status, direct.body.code]).toEqual([409, 'address_missing']);
  await page.goto('/checkout');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Where should this order go?');
  await expect(page.getByRole('button', { name: /^Place order/ })).toHaveCount(0);
  await healthy(page);
  await ask(page, 'order it');
  await expect(page.locator('.turn').last()).toContainText(/address/);
  await expect(page.locator('.bill').getByRole('button', { name: /^Place order for/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add your address' }).click();
  const box = page.getByRole('dialog', { name: 'Where should we deliver?' });
  await box.getByLabel(/^Address/).fill('Flat 4, Sample Road');
  await box.getByRole('button', { name: 'Deliver here' }).click();
  await expect(page.locator('.loc')).toContainText('Flat 4, Sample Road');
  await page.getByRole('button', { name: 'Order it now' }).click();
  await expect(page.getByRole('button', { name: /^Place order for/ })).toBeVisible();
  expect((await call(page, 'orders')).body.total).toBe(0);
});

test('an amount moves by ₹10 and ₹100, takes what is typed, and never passes the saved maximum', async ({ page }) => {
  await visit(page, { budget: 800 });
  await page.goto('/planner');
  const amount = page.getByLabel('Total budget for this meal'), step = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await amount.fill('649.50');
  await step('₹10 more');
  await expect(amount).toHaveValue('659.5');
  await step('₹100 less');
  await expect(amount).toHaveValue('559.5');
  await step('₹100 more'); await step('₹100 more'); await step('₹100 more');
  await expect(amount).toHaveValue('800');
  await expect(page.locator('.anote')).toContainText('₹800');
  await amount.fill('900');
  await page.getByRole('button', { name: 'Find meals' }).click();
  expect(await amount.evaluate((e: HTMLInputElement) => e.validationMessage)).toContain('₹800');
  expect((await call(page, 'profile')).body.budget).toBe(800);
  await healthy(page);
});

test('order details fill a wide screen, keep the receipt beside the actions, and stack on a phone', async ({ page }) => {
  await visit(page);
  await call(page, 'cart/items', { dish_id: 'D9002', quantity: 2 });
  const { confirmation_id } = (await call(page, 'orders/preview', {})).body, { order } = (await call(page, 'orders', { confirmation_id })).body;
  await page.goto('/orders/' + order.order_id);
  const line = page.locator('.olines li');
  await expect(line).toContainText('Masala Dosa (Large)');
  expect((await line.locator('img').boundingBox())!.width).toBeLessThanOrEqual(72);
  const main = (await page.locator('.tmain').boundingBox())!, side = (await page.locator('.tside').boundingBox())!;
  expect(side.x).toBeGreaterThan(main.x + main.width);
  expect(Math.abs(side.y - main.y)).toBeLessThan(4);
  // One yes was given, so the receipt shows one.
  const approval = page.locator('.receipt');
  await expect(approval).toContainText('Given once');
  await expect(approval).not.toContainText('Given twice');
  await healthy(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await page.locator('.tside').boundingBox())!.y).toBeGreaterThan(main.y + 200);
  await fits(page);
});

test('there is one footer, and nothing rests under the bar on top', async ({ page }) => {
  await visit(page);
  for (const path of ['/', '/explore', '/groups', '/planner', '/profile', '/orders']) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('footer')).toHaveCount(1);
    const bar = (await page.locator('.top').boundingBox())!, title = (await page.locator('h1').boundingBox())!;
    expect(title.y, path).toBeGreaterThanOrEqual(bar.y + bar.height);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const foot = await page.locator('footer').evaluate(e => { const r = e.getBoundingClientRect(); return Math.round(document.documentElement.scrollHeight - (r.bottom + scrollY)); });
    expect(foot, path).toBeLessThanOrEqual(2);
  }
});

test('groups: numbered newest first, food filters count kitchens, readiness is told apart, and the wheel moves the chat and then the page', async ({ page, browser }) => {
  test.slow();
  await page.goto('/welcome');
  expect((await call(page, 'auth/signup', { email: `owner.${Date.now()}@example.org`, password: 'a long test password', profile: { name: 'Meera', city: 'Pune', diet: 'nonveg', allergens: [], budget: 5000, address: '4 FC Road' } })).status).toBe(201);
  // Healthy food is on no menu here, and that is said, with what comes closest.
  await page.goto('/group/new');
  await expect(page.locator('.kcard').first()).toBeVisible();
  const kinds = page.locator('.opts').first();
  await kinds.locator('label').filter({ hasText: 'Healthy' }).click();
  await expect(page.locator('.kcard')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /light/i }).first()).toBeVisible();
  await kinds.locator('label').filter({ hasText: 'Street Food' }).click();
  await expect(page.locator('.kcard')).toHaveCount(1);
  let link = '';
  for (const title of ['First lunch', 'Second lunch']) { const made = await call(page, 'groups', { restaurant_id: 'R901', city: 'Pune', budget: 300, title }); expect(made.status).toBe(201); link = made.body.invitation; }
  const { groups } = (await call(page, 'groups')).body, { id } = groups[0];
  await page.goto('/groups');
  await expect(page.locator('.ghist li').first()).toContainText('Second lunch');
  await expect(page.locator('.ghist .gno').first()).toHaveText('1');
  await shot(page, 'groups-list');
  const other = await (await browser.newContext()).newPage();
  await visit(other, { diet: 'Vegetarian', budget: 150 });
  expect((await call(other, 'groups/join', { invitation: link, name: 'Asha' })).status).toBeLessThan(300);
  expect((await call(other, `groups/${id}/items`, { operation: 'add', shared: false, items: [{ dish_id: 'D9001', quantity: 1, expected_price: 120 }] })).status).toBe(200);
  const mine = (await call(other, 'groups/' + id)).body.group.mine;
  await call(other, `groups/${id}/ready`, { ready: true, review: mine.review });
  await page.goto('/group/' + id);
  await expect(page.getByText('Your friend is done. You have no food yet').first()).toBeVisible();
  await expect(page.getByText('Everybody is done')).toHaveCount(0);
  // Her own ₹150 has ₹30 left while the group has ₹180.
  await other.goto(`/group/${id}?tab=menu`);
  await expect(other.locator('.gleft')).toContainText('₹30');
  await expect(other.locator('.gleft')).toContainText('₹180');
  for (let i = 0; i < 24; i++) await call(i % 2 ? page : other, `groups/${id}/messages`, { id: crypto.randomUUID(), text: 'Message number ' + i });
  await page.goto(`/group/${id}?tab=chat`);
  const log = page.locator('.glog'), at = () => log.evaluate(e => e.scrollTop);
  await expect(log).toContainText('Message number 23');
  await expect(page.locator('.gchat textarea')).toBeInViewport({ ratio: 1 });
  await expect.poll(at).toBeGreaterThan(200);
  const box = (await log.boundingBox())!, start = await at();
  await page.mouse.move(box.x + box.width / 2, box.y + 30);
  await page.mouse.wheel(0, -150);
  await expect.poll(at).toBeLessThan(start);
  // At its end the wheel goes on to the page.
  await log.evaluate(e => { e.scrollTop = e.scrollHeight; });
  await page.waitForTimeout(400);
  await page.mouse.wheel(0, 300); await page.waitForTimeout(400); await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await healthy(page);
  await shot(page, 'chat');
  expect((await call(page, 'orders')).body.total).toBe(0);
});
