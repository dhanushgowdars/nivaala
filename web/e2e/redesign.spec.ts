import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, openOrder, visit } from './helpers.ts';

/** Elements that reach past the sides of a panel, or text that is cut off inside it. */
const spills = (page: Page, panel: string) => page.locator(panel).evaluate(p => {
  const box = p.getBoundingClientRect(), out: string[] = [];
  for (const e of p.querySelectorAll<HTMLElement>('*')) {
    const r = e.getBoundingClientRect();
    if (r.width && !e.closest('.sr') && getComputedStyle(e).position !== 'absolute' && (r.right > box.right + 1 || r.left < box.left - 1)) out.push(e.className + ' ' + e.textContent?.slice(0, 30));
  }
  if (p.scrollWidth > p.clientWidth) out.push('scrolls sideways');
  return out;
});
const lines = async (page: Page) => (await call(page, 'cart')).body.cart.items.map((i: { name: string, quantity: number }) => [i.name, i.quantity]);

for (const width of [1181, 1280, 1440, 1920]) test(`Genie beside the food keeps everything inside its panel at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await visit(page);
  await page.goto('/explore');
  // It takes no room until it is asked for.
  await expect(page.locator('.rail')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ask Genie' }).click();
  await expect(page.locator('.rail')).toBeFocused();
  await page.locator('.rail textarea').fill('something spicy under 300');
  await page.locator('.rail textarea').press('Enter');
  await expect(page.locator('.rail .cp').first()).toBeVisible();
  expect(await spills(page, '.rail')).toEqual([]);
  await expect(page.locator('.rail .cp').first().locator('.lists')).toBeVisible();
  await page.locator('.rail .wm summary').click();
  expect(await spills(page, '.rail')).toEqual([]);
  await fits(page);
  await healthy(page);
  await page.getByRole('link', { name: 'Open full Genie' }).click();
  await expect(page.locator('.lead')).toBeVisible();
  await page.goBack();
  await page.locator('.rail').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('.rail')).toHaveCount(0);
});

test('quick add shows on hover and on keyboard focus, and pointing never adds', async ({ page }) => {
  await visit(page);
  await page.goto('/explore?query=idli');
  const card = page.locator('.card'), quick = card.locator('.qa');
  await page.mouse.move(2, 2);
  await expect(quick).toHaveCSS('opacity', '0');
  await card.hover();
  await expect(quick).toHaveCSS('opacity', '1');
  await quick.hover();
  await page.mouse.move(2, 2);
  await expect(quick).toHaveCSS('opacity', '0');
  expect(await lines(page)).toEqual([]);
  await quick.getByRole('button').focus();
  await expect(quick).toHaveCSS('opacity', '1');
  await page.keyboard.press('Enter');
  // The button becomes the counter in the same place, and focus stays with it.
  await expect(quick.locator('.stepper')).toContainText('1');
  await expect.poll(() => quick.evaluate(q => q.contains(document.activeElement))).toBe(true);
  expect(await lines(page)).toEqual([['Idli Sambar', 1]]);
  await page.mouse.move(2, 2);
  // Once it is in the order, the count stays in sight.
  await expect(quick).toHaveCSS('opacity', '1');
});

test('a food with several versions asks which one before anything is added', async ({ page }) => {
  await visit(page);
  await page.goto('/explore?query=masala dosa');
  await page.locator('.card').first().hover();
  await page.locator('.card .qa button').first().click();
  const dialog = page.getByRole('dialog', { name: /Choose your Masala Dosa/ });
  await expect(dialog.locator('.pk li')).not.toHaveCount(0);
  await expect(dialog).toContainText('Portion sizes are not listed');
  expect(await lines(page)).toEqual([]);
  await healthy(page);
  await dialog.getByRole('button', { name: /^Add/ }).last().click();
  await expect.poll(async () => (await lines(page)).length).toBe(1);
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('quick add is always there and large enough', async ({ page }) => {
    await visit(page);
    await page.goto('/explore?query=idli');
    const quick = page.locator('.card .qa');
    await expect(quick).toHaveCSS('opacity', '1');
    const box = (await quick.getByRole('button').boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await quick.getByRole('button').tap();
    await expect(page.locator('.dock')).toBeVisible();
    await page.locator('.dock').tap();
    await expect(page.getByRole('dialog', { name: 'Your order' })).toBeVisible();
    await healthy(page);
  });
});

test('"under" and "within" are shown as they were said, and hold as they were said', async ({ page }) => {
  await visit(page);
  const paise = /₹\d+\.(99|01)/;
  await ask(page, 'something spicy under 300');
  // It limits this conversation's search, and the order from the first dish on.
  await expect(page.locator('.taste')).toContainText('Under ₹300, this chat only');
  await expect(page.locator('main')).not.toContainText(paise);
  expect((await call(page, 'limits')).body.order.max_total).toBeUndefined();
  await page.locator('.lead').getByRole('button', { name: /^Add/ }).click();
  await expect(page.locator('.rail .budget')).toContainText('under ₹300');
  expect((await call(page, 'limits')).body.order.max_total).toBe(299.99);
  await expect(page.locator('.rail')).not.toContainText(paise);
  await page.goto('/checkout');
  await expect(page.locator('.rcpt')).toBeVisible();
  await expect(page.locator('main')).toContainText('Under ₹300');
  await expect(page.locator('main')).not.toContainText(paise);
  await call(page, 'cart/items', { operation: 'clear' });
  // A strict limit is only given up by the person, so it is taken away first.
  await page.goto('/genie');
  await page.getByRole('button', { name: 'Remove the limit: Under ₹300 in total' }).click();
  await expect(page.locator('.limits')).toHaveCount(0);
  await ask(page, 'something spicy within 300');
  await expect(page.locator('.taste')).toContainText('Up to ₹300, this chat only');
  await page.locator('.lead').last().getByRole('button', { name: /^Add/ }).click();
  await expect(page.locator('.limits')).toContainText('Up to ₹300 in total');
  expect((await call(page, 'limits')).body.order.max_total).toBe(300);
});

test('scrolling or arrow keys over the saved limit cannot change it', async ({ page }) => {
  await visit(page, { budget: 500 });
  await page.goto('/profile');
  const field = page.getByLabel('Most for one order');
  await field.focus();
  await page.keyboard.press('ArrowUp');
  await field.hover();
  await page.mouse.wheel(0, -120);
  await page.keyboard.press('ArrowDown');
  await expect(field).toHaveValue('500');
  await page.getByRole('button', { name: 'Save food limits' }).click();
  await expect(page.locator('#toast')).toBeVisible();
  expect((await call(page, 'profile')).body.budget).toBe(500);
});

test('going over the limit offers ways forward and changes nothing by itself', async ({ page }) => {
  await visit(page, { budget: 200 });
  await call(page, 'cart/items', { dish_id: 'D9004' });
  const before = await lines(page);
  await page.goto('/dish/masala-dosa?d=D9002');
  await page.locator('.di').getByRole('button', { name: /^Add/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await lines(page)).toEqual(before);
  await healthy(page);
  await dialog.getByRole('button', { name: /^Keep my order/ }).click();
  expect(await lines(page)).toEqual(before);
  await openOrder(page);
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
});

test('when Genie cannot do something, the ways forward are buttons', async ({ page }) => {
  await visit(page);
  await ask(page, 'something spicy under 300');
  await page.locator('.lead').getByRole('button', { name: /^Add/ }).click();
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  const before = await lines(page);
  await ask(page, 'make it four');
  expect(await lines(page)).toEqual(before);
  // The limit could mean one dish or the order, so Genie asks, and an answer is one press away.
  await page.getByRole('button', { name: 'For the whole order' }).click();
  await expect(page.locator('.me').last()).toContainText('for the whole order');
  await expect(page.locator('.doing')).toHaveCount(0, { timeout: 20_000 });
  expect(await lines(page)).toEqual(before);
  await expect(page.locator('.say').last()).toContainText('under ₹300 for the whole order');
  await ask(page, 'make it four');
  await expect(page.locator('.say').last()).toContainText('Nothing changed');
  expect(await lines(page)).toEqual(before);
  // A firm refusal still leads somewhere.
  await expect(page.locator('.turn').last().getByRole('button', { name: 'Change my order' })).toBeVisible();
});

test('home tabs work with arrow keys, and See all opens the same search', async ({ page }) => {
  await visit(page);
  const tab = (name: string) => page.getByRole('tab', { name });
  await page.locator('.disc .card').first().waitFor();
  await tab('For').or(tab('Good now')).first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('₹150 or less')).toBeFocused();
  await expect(tab('₹150 or less')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.found, #found')).toHaveAttribute('aria-busy', 'false');
  for (const price of await page.locator('#found .card .facts b').allInnerTexts()) expect(Number(price.slice(1))).toBeLessThanOrEqual(150);
  await page.locator('.disc').getByRole('link', { name: 'See all' }).click();
  await expect(page).toHaveURL(/max_price=150/);
  await expect(page.getByLabel('Price', { exact: true })).toHaveValue('150');
});
