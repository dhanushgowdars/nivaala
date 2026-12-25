import { expect, test } from '@playwright/test';
import { fits, healthy, visit } from './helpers.ts';

test('kitchens show their front and true numbers, dishes show food', async ({ page }) => {
  await visit(page);
  await page.goto('/explore?show=kitchens');
  await expect(page.locator('.kit')).toHaveCount(4);
  await expect(page.locator('.kit .kt .shop')).toHaveCount(4);
  await expect(page.locator('.kit .kt img')).toHaveCount(0);
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await fits(page);
    // No name is cut, and every front stands whole inside its own picture.
    expect(await page.locator('.kit').evaluateAll(list => list.flatMap(k => { const h = k.querySelector('h3')!, a = k.querySelector('.kt')!.getBoundingClientRect(), s = k.querySelector('.shop')!.getBoundingClientRect();
      return h.scrollWidth > h.clientWidth + 1 || s.left < a.left || s.right > a.right || s.top < a.top || s.bottom > a.bottom + 1 ? [h.textContent] : []; }))).toEqual([]);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await healthy(page);
  const card = page.locator('.kit').first(), before = await card.locator('.kb').boundingBox();
  await card.hover();
  await page.waitForTimeout(500);
  const after = await card.locator('.kb').boundingBox();
  expect([after!.width, after!.height]).toEqual([before!.width, before!.height]);
  const name = await card.locator('h3').innerText(), fit = await card.locator('.fit').innerText();
  const [dishes, from] = [/^(\d+)/.exec(fit)![1], /₹[\d.,]+/.exec(fit)![0]];
  await card.locator('h3 a').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(page.locator('.rh')).toContainText(new RegExp(`^.*${dishes} dish(es)? that fit your limits, from ${from.replace('.', '\\.')}`, 's'));
  await page.goto('/explore');
  await expect(page.locator('.card .ph img').first()).toBeVisible();
  await expect(page.locator('.card .shop')).toHaveCount(0);
});
