import { expect, test } from '@playwright/test';
import { ask, call, visit } from './helpers.ts';

// Phase 7.2B: what a real model wrote and did on 24 December, played back by the scripted model.

test('asked to choose, Genie names one dish and says why, and its card comes first', async ({ page, request }) => {
  await visit(page);
  const message = 'Which masala dosa would you pick for lunch and why?';
  await request.post('/__test/model/script', { data: { message, search: { dish: 'masala dosa' }, text:
    'Here are a few popular dosas:\n\n1. **Masala Dosa** – Dosa Point – ₹95  \n2. **Masala Dosa (Large)** – Udupi Corner – ₹170\n\nWhich one sounds good for your lunch?' } });
  await ask(page, message);
  const turn = page.locator('.turn').last();
  await expect(turn.locator('.say')).toContainText(/I would pick Masala Dosa.* from .*: it is .* of the 2 I compared/);
  await expect(turn).not.toContainText(/popular/i);
  const picked = /I would pick (.*?) from/.exec(await turn.locator('.say').innerText())![1]!;
  await expect(turn.locator('.lead h3')).toHaveText(picked);
  expect(await turn.locator('.say').evaluate(e => e.textContent)).not.toMatch(/\n\s*\n/);
});

test('every dish Genie names has its own card, and an allergen is never called absent', async ({ page, request }) => {
  await visit(page, { avoid: ['Peanut'] });
  const message = 'Show me masala dosas and tell me how they differ';
  await request.post('/__test/model/script', { data: { message, search: { dish: 'masala dosa' }, text:
    'Here are fresh, peanut‑free picks:\n\n1. Masala Dosa (Large) – ₹170 – Udupi Corner\n2. Masala Dosa – ₹95 – Dosa Point\n\nAll completely safe for your allergy! Pick any you like.' } });
  await ask(page, message);
  const turn = page.locator('.turn').last();
  await expect(turn).toContainText('Here are fresh picks with no peanut listed:');
  await expect(turn).toContainText('The menu only shows declared allergens');
  await expect(turn).not.toContainText(/peanut.free|safe/i);
  // The cards replace the numbered lines, and no hole stays where those were.
  expect(await turn.locator('.say').evaluate(e => e.textContent)).not.toMatch(/\n\s*\n/);
  // Real cards, in the order of the answer, with the price of the dish itself.
  await expect(turn.locator('a[href^="/dish/"]').filter({ hasText: /Dosa/ })).toHaveText(['Masala Dosa (Large)', 'Masala Dosa']);
  await expect(turn.locator('.rows')).toContainText('₹95');
  await turn.getByRole('button', { name: 'Compare 2' }).click();
  await expect(turn.locator('.swapin')).toContainText('₹95');
  await turn.locator('.rows').getByRole('button', { name: /^Add/ }).first().click();
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  expect((await call(page, 'cart')).body.cart.items.map((i: { restaurant_name: string, unit_price: number }) => [i.restaurant_name, i.unit_price])).toEqual([['Dosa Point', 95]]);
});

test('a change to an open check gives a new check, and a yes to another kitchen changes both at once', async ({ page }) => {
  await visit(page);
  await ask(page, 'vada pav');
  await page.locator('.lead').getByRole('button', { name: /^Add/ }).click();
  await ask(page, 'make it two');
  await ask(page, 'order it');
  await expect(page.locator('.bill .sum')).toContainText('₹120');
  await ask(page, 'Yes, but make it one instead.');
  await expect(page.locator('.bill .sum')).toContainText('₹60');
  expect((await call(page, 'orders')).body.total).toBe(0);
  await page.locator('.bill').getByRole('button', { name: 'Not yet' }).click();
  await expect(page.locator('.doing')).toHaveCount(0);
  await ask(page, 'medu vada');
  await ask(page, 'add medu vada to my cart');
  const turn = page.locator('.turn').last();
  if (await turn.getByRole('button', { name: 'Yes, start a new order' }).count() === 0) await ask(page, 'add the first one');
  await expect(page.locator('.turn').last()).toContainText('Shall I empty the cart and add Medu Vada (₹70) instead?');
  await expect(page.locator('.rail .lines')).toContainText('Vada Pav');
  await page.getByRole('button', { name: 'Yes, start a new order' }).click();
  await expect(page.locator('.rail .lines')).toContainText('Medu Vada');
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  expect((await call(page, 'orders')).body.total).toBe(0);
});
