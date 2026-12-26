import { expect, test } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

const pages = ['/', '/explore', '/explore?show=kitchens', '/explore?query=pizza', '/dish/masala-dosa', '/restaurant/R901', '/genie', '/checkout', '/orders', '/profile', '/connect'];
for (const [width, height, note] of [[320, 640, ''], [360, 740, ''], [375, 667, ''], [390, 844, ''], [430, 932, ''], [768, 1024, ''], [1024, 768, ''], [1280, 800, ''], [1440, 900, ''], [1920, 1080, ''], [640, 450, ' as 1280 at 200% zoom']] as const) {
  test(`every page fits and is accessible at ${width} px${note}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    // Animations finish at once, so colours are measured in their final state.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/welcome');
    await fits(page);
    await healthy(page);
    await page.goto('/welcome/new');
    await fits(page);
    await healthy(page);
    await visit(page, { avoid: ['Peanut'] });
    await ask(page, 'something spicy within 400');
    await call(page, 'cart/items', { dish_id: 'D9002', quantity: 2 });
    for (const path of pages) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('.loading')).toHaveCount(0);
      await fits(page);
      // Whatever passes under a bar that stays in place is half covered for a moment, which is no small target. owner.spec.ts checks what the box covers at rest.
      if (path === '/genie') await page.evaluate(() => document.querySelectorAll<HTMLElement>('.top,.cbar,.tabbar').forEach(e => { e.style.position = 'static'; }));
      await healthy(page);
      expect(await page.locator('h1').count(), path).toBe(1);
      expect(await page.evaluate(() => [...document.images].filter(i => i.complete && !i.naturalWidth).map(i => i.src)), path).toEqual([]);
    }
    const { confirmation_id } = (await call(page, 'orders/preview', {})).body;
    const { order } = (await call(page, 'orders', { confirmation_id })).body;
    await page.goto('/orders/' + order.order_id);
    await expect(page.locator('.steps')).toBeVisible();
    await fits(page);
    await healthy(page);
    expect(errors).toEqual([]);
  });
}

test('dialogs are accessible, trap focus and give it back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, { avoid: ['Dairy'] });
  await call(page, 'cart/items', { dish_id: 'D9004' });
  await page.goto('/explore');
  for (const [name, title] of [['Change', 'Your food limits'], [/^Your order/, 'Your order'], [/^Pune/, 'Where should we deliver?']] as const) {
    const opener = page.getByRole('button', { name, exact: typeof name === 'string' }).first();
    await opener.click();
    await expect(page.getByRole('dialog', { name: title })).toBeVisible();
    await fits(page);
    await healthy(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(opener).toBeFocused();
  }
});

test('on a phone the approval button is not covered', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page);
  await ask(page, 'something spicy within 400');
  await page.locator('.lead').getByRole('button', { name: /^Add/ }).click();
  await expect(page.locator('.lead .stepper')).toBeVisible();
  await ask(page, 'order it');
  const place = page.locator('.bill').getByRole('button', { name: /^Place order for/ });
  await expect(place).toBeVisible();
  // Something on top of the button would be found here instead of it.
  await expect.poll(() => place.evaluate(b => { const r = b.getBoundingClientRect(); return [r.top + 4, r.bottom - 4].every(y => b.contains(document.elementFromPoint(r.left + r.width / 2, y))); })).toBe(true);
});

test('an order can be placed with the keyboard alone', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Tab does not reach links in WebKit unless a system setting is on. Check on a real Safari');
  await visit(page);
  await page.goto('/explore?query=idli');
  await expect(page.locator('.card')).toHaveCount(1);
  const reach = async (name: RegExp, role: 'link' | 'button' = 'button') => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab');
      const found = await page.evaluate(() => { const e = document.activeElement as HTMLElement; return { text: e.getAttribute('aria-label') ?? e.innerText, role: e.tagName === 'A' ? 'link' : 'button', outline: getComputedStyle(e).outlineStyle }; });
      if (found.role === role && name.test(found.text)) { expect(found.outline, 'visible focus').not.toBe('none'); return page.keyboard.press('Enter'); }
    }
    throw Error('Not reached: ' + name);
  };
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await reach(/^Idli Sambar$/, 'link');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page.locator('.di')).toBeVisible();
  await reach(/^Add Idli/);
  await page.locator('.dock').waitFor();
  await reach(/View order/);
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  await reach(/^Check the order$/, 'link');
  await expect(page.locator('.rcpt')).toBeVisible();
  await reach(/^Place order for/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your order is placed');
});
