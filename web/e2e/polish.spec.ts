import { expect, test } from '@playwright/test';
import { ask, call, fits, healthy, shot, visit } from './helpers.ts';

// The answers of Genie as the owner asked for them (9B.2).
test('a dinner for two is one heading, a comparison and cards, and stays readable after a move to another city', async ({ page }) => {
  await visit(page);
  const words = 'vegetarian dinner for two under 600';
  await ask(page, words);
  const turn = page.locator('.turn').last(), cards = turn.locator('.pcard');
  await expect(turn.getByRole('heading', { level: 3 }).first()).toHaveText(/^Here (?:is|are) /);
  await expect(cards.first()).toContainText('left of ₹600');
  const dishes = await cards.locator('li h4').allInnerTexts(), prices = await cards.locator('.pprice b').allInnerTexts();
  expect(prices.every(p => Number(p.replace(/[^\d.]/g, '')) < 600)).toBe(true);
  // Cards never lie on each other, wherever the page is scrolled to.
  await page.mouse.wheel(0, 900);
  const boxes = await cards.evaluateAll(all => all.map(c => c.getBoundingClientRect()).map(b => [b.left, b.top, b.right, b.bottom] as const));
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1).toBe(false);
  await expect(turn).not.toContainText(/\*\*|undefined|NaN|Status |I counted/);
  await healthy(page);
  await shot(page, 'meals');

  await call(page, 'profile', { city: 'Delhi' }, 'PATCH');
  await page.reload();
  const past = page.locator('.turn').first();
  await expect(past).toContainText('From Pune');
  // Everything that was recorded is there, and nothing of it leads, adds or orders.
  expect(await past.locator('.pcard li h4').allInnerTexts()).toEqual(dishes);
  expect(await past.locator('.pcard .pprice b').allInnerTexts()).toEqual(prices);
  await expect(past.locator('.pcard :is(a,button)')).toHaveCount(0);
  await expect(past.locator('.pcard img').first()).toBeVisible();
  await healthy(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  await healthy(page);
  await shot(page, 'past-meals');
  await past.getByRole('button', { name: 'Find similar meals in Delhi' }).click();
  await expect(page.locator('.turn')).toHaveCount(2);
  await expect(page.locator('.turn').last().locator('.me')).toContainText(words);
  await expect(page.locator('.doing')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('.turn').last().locator('.etag')).toHaveCount(0);
  expect((await call(page, 'cart')).body.cart.items).toEqual([]);
});

test('an order and its receipt are cards in the conversation, and the receipt shows every check', async ({ page }) => {
  await visit(page, { avoid: ['Peanut'] });
  await ask(page, 'A complete meal under ₹600');
  await page.locator('.turn').last().getByRole('button', { name: /^Add this meal/ }).first().click();
  await expect(page.locator('.bill.now')).toBeVisible();
  await ask(page, 'order it');
  await page.getByRole('button', { name: /^Place order for/ }).click();
  await expect(page.locator('.oc .bill, .oc li').first()).toBeVisible();
  await expect(page.locator('.doing')).toHaveCount(0);
  await ask(page, 'show my safety receipt');
  const receipt = page.locator('.turn').last().getByRole('region', { name: 'Safety receipt' });
  await expect(receipt).toContainText('No dish lists peanut');
  await expect(receipt).toContainText('of ₹600');
  for (const name of ['Diet', 'Declared allergens', 'Budget', 'Prices', 'Kitchen', 'Whose order', 'Approval']) await expect(receipt.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(receipt).not.toContainText('Not written down');
  await healthy(page);
  await shot(page, 'receipt');
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
});
