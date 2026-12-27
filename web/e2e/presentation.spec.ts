import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

const plan = (page: Page, message: string, search: object, pieces: string[]) =>
  page.evaluate(body => fetch('/__test/model/script', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(() => {}), { message, search, pieces });

test('a name is optional at signup, greets the person, and can be changed and removed', async ({ page }) => {
  await page.goto('/welcome/new');
  await page.getByLabel('Email').fill(randomUUID() + '@example.org');
  await page.getByLabel('Password', { exact: true }).fill(randomUUID());
  await page.getByLabel('City').selectOption('Pune');
  await page.getByLabel('Address').fill('1 Test Street');
  await page.getByLabel('Everything', { exact: true }).check();
  await page.getByLabel(/What should we call you/).fill('  Anjali ');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('.hi')).toHaveText(/^(Hello|Good \w+), Anjali$/);
  await page.goto('/genie');
  await expect(page.locator('.hello h2')).toHaveText('Tell me what you feel like eating, Anjali');
  await page.goto('/profile');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Anjali');
  const field = page.getByLabel(/What should we call you/), save = page.getByRole('button', { name: 'Save name' });
  await healthy(page);
  // Markup is refused by the server too, not only by the field.
  expect((await call(page, 'profile', { name: '<img src=x onerror=alert(1)>' }, 'PATCH')).status).toBe(400);
  await field.fill('Zoë D’Souza');
  await save.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zoë D’Souza');
  await page.getByLabel(/What should we call you/).fill('');
  await save.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your profile');
  await page.goto('/');
  await expect(page.locator('.hi')).toHaveText(/^(Hello|Good \w+)$/);
});

test('a guest is greeted without a name', async ({ page }) => {
  await visit(page);
  await expect(page.locator('.hi')).toHaveText(/^(Hello|Good \w+)$/);
  await page.goto('/genie');
  await expect(page.locator('.hello h2')).toHaveText('Tell me what you feel like eating');
});

test('Markdown is drawn, its signs are not, and markup stays words', async ({ page }) => {
  await visit(page);
  await page.goto('/genie');
  let dialogs = 0;
  page.on('dialog', d => { dialogs++; void d.dismiss(); });
  const words = 'tell me about the masala dosa please';
  await plan(page, words, { dish: 'masala dosa' }, ['I would pick **Masala Dosa** today. <img src=x onerror=alert(1)>']);
  await ask(page, words);
  const say = page.locator('.turn').last().locator('.say').first();
  await expect(say.locator('strong')).toHaveText('Masala Dosa');
  await expect(say).not.toContainText('**');
  await expect(say.locator('img')).toHaveCount(0);
  expect(dialogs).toBe(0);
});

test('three dishes first and the rest on request', async ({ page }) => {
  await visit(page);
  await page.goto('/genie');
  await plan(page, 'cheapest food please', { max_price: 300 }, ['Here is some food.']);
  await ask(page, 'cheapest food please');
  const turn = page.locator('.turn').last(), more = turn.getByRole('button', { name: /^Show \d more$/ });
  await expect(turn.locator('.rows .row')).toHaveCount(2);
  await more.click();
  await expect(turn.locator('.rows .row')).toHaveCount(4);
  await expect(more).toHaveCount(0);
});

test('a change shows the live order with its limit, and checkout only on request', async ({ page }) => {
  await visit(page);
  await ask(page, 'masala dosa under 400');
  await ask(page, 'add the first one');
  const now = page.getByRole('region', { name: 'Your order now' }), cart = async () => (await call(page, 'cart')).body.cart;
  await expect(now.locator('.bl li')).toHaveCount(1);
  await expect(page).toHaveURL(/\/genie$/);
  const { total, items: [line] } = await cart();
  await expect(now.locator('.sum b')).toHaveText('₹' + total);
  await expect(now).toContainText('Your limit for this order');
  await expect(page.locator('.turn').last().locator('.say').first()).not.toContainText('Your cart has');
  await healthy(page);
  // Changed by hand in the panel, the card follows.
  await now.getByRole('button', { name: 'Change order' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'One more ' + line.name, exact: true }).click();
  await expect.poll(async () => (await cart()).items[0].quantity).toBe(line.quantity + 1);
  await page.keyboard.press('Escape');
  await expect(now.locator('.sum b')).toHaveText('₹' + (await cart()).total);
  await fits(page);
  await now.getByRole('link', { name: 'Review and check out' }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  expect((await call(page, 'orders')).body.total).toBe(0);
});

test('a finished order makes room when something new is asked', async ({ page }) => {
  await visit(page);
  await ask(page, 'I want something spicy within ₹300');
  await ask(page, 'add the first one');
  await ask(page, 'order it');
  await ask(page, 'yes');
  await expect(page.locator('.oc')).toHaveCount(1);
  const id = (await call(page, 'orders')).body.orders[0].order_id;
  await page.evaluate(id => fetch(`/__test/order/${id}/ahead/200`, { method: 'POST' }).then(() => {}), id);
  await page.reload();
  await expect(page.locator('.oc')).toContainText(/Delivered|enjoy/i);
  await ask(page, 'show me something else');
  await expect(page.locator('.oc')).toHaveCount(0);
  await expect(page.locator('.ocp')).toHaveCount(1);
});

test('Home greets by the hour, asks one question all day, and its ideas fit the time', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T08:00:00+05:30'));
  await visit(page);
  const asked: string[] = [];
  page.on('request', r => { if (r.url().endsWith('/api/chat')) asked.push(r.url()); });
  // The page that was opened at eight is loaded again at one and at eight in the evening, as a tab that stays open is.
  for (const [hour, hello, tab] of [['08', 'Good morning', 'For breakfast'], ['13', 'Good afternoon', 'For lunch'], ['20', 'Good evening', 'For dinner']] as const) {
    await page.clock.setFixedTime(new Date(`2026-12-27T${hour}:00:00+05:30`));
    await page.goto('/');
    await expect(page.locator('.hi')).toHaveText(hello);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('What are you craving today?');
    await expect(page.locator('.sug button')).toHaveCount(3);
    await expect(page.getByRole('tab', { name: tab })).toBeVisible();
    await expect(page.locator('.sug')).not.toContainText({ '08': /lunch|dinner/i, '13': /breakfast|dinner/i, '20': /breakfast|lunch/i }[hour]);
  }
  expect(asked).toEqual([]);
  await healthy(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
});
