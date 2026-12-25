import { expect, test, type Browser, type Page } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

// Every person has a browser of their own. Nothing here asks the model for anything.
let made = 0;
async function host(page: Page, budget = 5000) {
  await page.goto('/welcome');
  const { status } = await call(page, 'auth/signup', { email: `host${++made}.${Date.now()}.${Math.random().toString(36).slice(2)}@example.org`, password: 'a long test password', profile: { name: 'Meera', city: 'Pune', diet: 'nonveg', allergens: [], budget, address: 'Test lane 1' } });
  expect(status).toBe(201);
}
async function start(page: Page, kitchen = 'R901') {
  await page.goto('/group/new?kitchen=' + kitchen);
  await page.getByLabel('Name of the group').fill('Friday lunch');
  await page.getByRole('button', { name: 'Start the group' }).click();
  await expect(page.getByRole('heading', { name: 'Friday lunch' })).toBeVisible();
  return { link: await page.getByLabel('Invitation link').inputValue(), id: page.url().split('/').at(-1)! };
}
async function friend(browser: Browser, link: string, { name = 'Asha', diet = 'Vegetarian', avoid = ['Peanut'] } = {}) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 } }), page = await context.newPage();
  await page.goto(link);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Join Friday lunch');
  await expect(page).toHaveURL(/\/join$/);
  await page.getByLabel('Your name in the group').fill(name);
  await page.getByLabel(diet, { exact: true }).check();
  for (const a of avoid) await page.getByLabel(a, { exact: true }).check();
  return page;
}
const join = async (page: Page) => { await page.getByRole('button', { name: 'Join the group' }).click(); await expect(page.getByRole('heading', { name: 'Your food' })).toBeVisible(); };
const row = (page: Page, name: string) => page.locator('.gmenu .row').filter({ has: page.getByRole('heading', { name, exact: true }) });

test('friends choose on their phones, the host sees it, locks, checks out and approves', async ({ page, browser }) => {
  await host(page);
  await page.goto('/orders');
  await page.getByRole('link', { name: 'Start a group order' }).click();
  await expect(page.locator('select[name=kitchen]')).toBeVisible();
  await healthy(page);
  const { link } = await start(page);
  expect(link).toMatch(/\/join#[\w-]{43}$/);
  await healthy(page);
  await fits(page);
  const asha = await friend(browser, link);
  await healthy(asha);
  await fits(asha);
  await join(asha);
  await expect(row(asha, 'Lemon Rice')).toHaveCount(0);
  await row(asha, 'Masala Dosa').getByRole('button', { name: /^Add Masala Dosa/ }).click();
  await expect(asha.locator('section[aria-labelledby=hmine]')).toContainText('Masala Dosa');
  await healthy(asha);
  await fits(asha);
  // The host's page brings it by itself.
  await expect(page.locator('.gpeople')).toContainText('1 × Masala Dosa', { timeout: 20_000 });
  await expect(page.locator('.gpeople')).toContainText('Asha');
  await expect(row(page, 'Lemon Rice').getByRole('button', { name: /^Add for everyone/ })).toHaveCount(0);
  await row(page, 'Idli Sambar').getByRole('button', { name: /^Add for everyone/ }).click();
  await expect(page.locator('section[aria-labelledby=hshared]')).toContainText('Idli Sambar');
  await expect(asha.locator('section[aria-labelledby=hshared]')).toContainText('Idli Sambar', { timeout: 20_000 });
  await expect(asha.locator('section[aria-labelledby=hmine] .sum')).toContainText('₹165');
  await page.getByRole('button', { name: 'Lock and review' }).click();
  await expect(asha.getByText('The host has locked the group')).toBeVisible({ timeout: 20_000 });
  await expect(asha.getByRole('button', { name: /^(?:Add|Remove|One )/ })).toHaveCount(0);
  await expect(asha.getByRole('button', { name: /Lock|Check out|Reopen/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Check out/ }).click();
  await expect(page.getByRole('heading', { name: 'Check your order' })).toBeVisible();
  await expect(page.locator('.shares')).toContainText('Asha');
  await expect(page.locator('.chk')).toContainText('Fits the limits of all 2 people');
  await expect(page.locator('.what .stepper')).toHaveCount(0);
  await healthy(page);
  expect((await call(page, 'orders')).body.orders).toEqual([]);
  await page.getByRole('button', { name: 'Place order for ₹210' }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  await expect(page.locator('.shares')).toContainText('Asha');
  await expect(asha.getByText('The host approved this order.')).toBeVisible({ timeout: 20_000 });
  await healthy(asha);
  await fits(asha);
  await asha.context().close();
});

test('the host’s own cart is asked about, and a large group order needs two approvals', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await host(page);
  await call(page, 'cart/items', { dish_id: 'D9006' });
  const before = (await call(page, 'cart')).body.cart;
  const { id } = await start(page);
  const dosa = (await call(page, `groups/${id}/menu`)).body.dishes.find((d: { name: string }) => d.name === 'Masala Dosa');
  expect((await call(page, `groups/${id}/items`, { operation: 'add', items: [{ dish_id: dosa.id, quantity: 18, expected_price: dosa.price }] })).status).toBe(200);
  await expect(page.locator('.gpeople')).toContainText('18 × Masala Dosa', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Lock and review' }).click();
  await page.getByRole('button', { name: /^Check out/ }).click();
  await expect(page.getByRole('dialog', { name: 'Your own order is not empty' })).toBeVisible();
  await healthy(page);
  await page.getByRole('button', { name: 'Keep my own order' }).click();
  expect((await call(page, 'cart')).body.cart).toEqual(before);
  await page.getByRole('button', { name: /^Check out/ }).click();
  await page.getByRole('button', { name: 'Empty it and check out the group' }).click();
  await page.getByRole('button', { name: 'Approve ₹2,160' }).click();
  await expect(page.getByRole('heading', { name: 'One more yes for a large order' })).toBeVisible();
  await fits(page);
  expect((await call(page, 'orders')).body.orders).toEqual([]);
  await page.getByRole('button', { name: 'Yes, place this ₹2,160 order' }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  await fits(page);
});

test('a withdrawn link leads nowhere, and Genie’s ideas can be added for everyone', async ({ page, browser }) => {
  await host(page);
  const { link } = await start(page);
  const asha = await friend(browser, link, { avoid: [] });
  await join(asha);
  await expect(page.locator('.gpeople')).toContainText('Asha', { timeout: 20_000 });
  const ideas = page.getByRole('region', { name: 'For everyone to share', exact: true });
  await expect(ideas).toBeVisible();
  await ideas.getByRole('button', { name: /^Add for everyone/ }).first().click();
  await expect(page.locator('section[aria-labelledby=hshared] .lines li').first()).toBeVisible();
  await healthy(page);
  await page.getByRole('button', { name: 'Withdraw it' }).click();
  await expect(page.getByText('No link works at the moment.')).toBeVisible();
  const late = await (await browser.newContext()).newPage();
  await late.goto(link);
  await expect(late.getByRole('heading', { name: 'This invitation does not work' })).toBeVisible();
  await healthy(late);
  // Only a narrower limit can be said for a group, and it takes food off the menu at once.
  await asha.getByRole('button', { name: 'My limits here' }).click();
  await asha.getByLabel('Dairy').check();
  await asha.getByRole('button', { name: 'Save' }).click();
  await expect(asha.getByRole('dialog')).toHaveCount(0);
  await expect(row(asha, 'Masala Dosa')).toHaveCount(0);
  await healthy(asha);
  await fits(asha);
  await asha.getByRole('button', { name: 'Leave the group' }).click();
  await asha.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(asha.getByRole('heading', { name: 'Orders' }).or(asha.getByRole('heading', { name: 'No orders yet' })).first()).toBeVisible();
  await expect(page.locator('.gpeople')).not.toContainText('Asha', { timeout: 20_000 });
  await asha.context().close();
  await late.context().close();
});

test('Genie, meals and kitchens lead to a group order, and a guest is asked for an account first', async ({ page }) => {
  await visit(page);
  await ask(page, 'I want to order with friends');
  await expect(page.locator('.turn').last()).toContainText('everybody chooses their own food');
  await healthy(page);
  await page.getByRole('link', { name: 'Start a group order' }).click();
  await expect(page.getByText('The host of a group needs an account.')).toBeVisible();
  await healthy(page);
  await page.goto('/restaurant/R901');
  await page.getByRole('link', { name: 'Order from here with friends' }).click();
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Email').fill(`later.${Date.now()}@example.org`);
  await page.locator('#password').fill('a long test password');
  await page.getByLabel('Address').fill('Test lane 3');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/group\/new\?kitchen=R901$/);
  await expect(page.locator('select[name=kitchen]')).toHaveValue('R901');
  await ask(page, 'A complete meal under ₹600');
  await expect(page.locator('.meal').first().getByRole('link', { name: 'Order from here with friends' })).toBeVisible();
});

test('a cart with a group in it is not changed by hand or by Genie', async ({ page }) => {
  await host(page);
  const { id } = await start(page);
  await row(page, 'Idli Sambar').getByRole('button', { name: /^Add Idli/ }).click();
  await page.getByRole('button', { name: 'Lock and review' }).click();
  await page.getByRole('button', { name: /^Check out/ }).click();
  await expect(page.getByRole('heading', { name: 'Check your order' })).toBeVisible();
  await ask(page, 'order it');
  await expect(page.locator('.turn').last()).toContainText('group order');
  await expect(page.locator('.turn').last().getByRole('button', { name: /^Place order/ })).toHaveCount(0);
  await expect(page.locator('.rail .gnote')).toContainText('Group order, 1 person');
  await expect(page.locator('.rail .stepper')).toHaveCount(0);
  await healthy(page);
  await page.getByRole('button', { name: 'Take it out of my order' }).click();
  await expect(page.locator('.rail .gnote')).toHaveCount(0);
  expect((await call(page, 'groups/' + id)).body.group.status).toBe('locked');
});
