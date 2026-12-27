import { expect, test, type Locator } from '@playwright/test';
import { ask, call, visit } from './helpers.ts';

/** True when nothing lies over the top and bottom edge of an element. A sticky bar on top of it would be found instead. */
const clear = (what: Locator) => expect.poll(() => what.evaluate(b => {
  const r = b.getBoundingClientRect();
  return [r.top + 3, r.bottom - 3].every(y => b.contains(document.elementFromPoint(r.left + r.width / 2, y)));
})).toBe(true);

for (const [width, height] of [[320, 568], [390, 844], [430, 932], [768, 1024], [1024, 768], [1440, 900]] as const) {
  test(`the message box never covers what Genie offers at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await visit(page);
    await ask(page, 'something spicy within 400');
    const add = page.locator('.lead').getByRole('button', { name: /^Add/ });
    await add.focus();
    await clear(add);
    await add.click();
    await expect(page.locator('.lead .stepper')).toBeVisible();
    // At the very end of the page, the last line is still above the message box.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await clear(page.locator('.trace summary').last());
    await ask(page, 'order it');
    for (const name of [/^Place order for/, 'Not yet']) { const b = page.locator('.bill').getByRole('button', { name }); await b.focus(); await clear(b); }
    await page.locator('.bill').getByRole('button', { name: 'Not yet' }).click();
    await expect(page.locator('.bill')).toHaveCount(0);
    expect((await call(page, 'orders')).body.total).toBe(0);
  });
}

test('changing the order ends an open approval on the page as well', async ({ page }) => {
  await visit(page);
  await ask(page, 'something spicy');
  await page.locator('.lead').getByRole('button', { name: /^Add/ }).click();
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  await ask(page, 'order it');
  await expect(page.locator('.bill')).toBeVisible();
  await page.locator('.rail').getByRole('button', { name: /^One more/ }).click();
  await expect(page.getByText('Your order changed, so this check no longer counts.')).toBeVisible();
  await expect(page.locator('.bill')).toHaveCount(0);
  await expect(page.locator('.rail').getByRole('link', { name: 'Check the order' })).toBeVisible();
});

test('a limit said in chat is shown, removed in one press and put back', async ({ page }) => {
  await visit(page);
  await ask(page, 'something spicy, my budget is 300');
  await expect(page.locator('.taste')).toContainText('Spicy');
  await page.getByRole('button', { name: 'Remove the limit: Up to ₹300 in total' }).click();
  await expect(page.locator('.limits')).toHaveCount(0);
  expect((await call(page, 'limits')).body.order.max_total).toBeUndefined();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.limits')).toContainText('Up to ₹300 in total');
});

test('the microphone bars follow real sound and the microphone is released', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'The WebKit build for Windows has no audio stream to stand in for a microphone');
  await page.addInitScript(() => {
    class Fake { onstart?: () => void; onend?: () => void; start() { setTimeout(() => this.onstart?.(), 10); } abort() { this.onend?.(); } stop() {} }
    // A real audio stream from a tone, in place of a microphone.
    const getUserMedia = async () => {
      const sound = new AudioContext(), out = sound.createMediaStreamDestination(), tone = sound.createOscillator();
      tone.frequency.value = 1500; tone.connect(out); tone.start();
      Object.assign(window, { heard: out.stream });
      return out.stream;
    };
    Object.assign(window, { SpeechRecognition: Fake });
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia } });
  });
  await visit(page);
  await page.goto('/genie');
  await page.getByRole('button', { name: 'Speak instead' }).click();
  await expect(page.locator('.wave.live')).toBeVisible();
  await expect.poll(() => page.locator('.wave i').evaluateAll(bars => Math.max(...bars.map(b => new DOMMatrix(getComputedStyle(b).transform).d)))).toBeGreaterThan(.4);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as unknown as { heard: MediaStream }).heard.getTracks().every(t => t.readyState === 'ended'))).toBe(true);
});

test('sign in: fields and buttons share one width and the password can be shown', async ({ page }) => {
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/welcome');
    await expect(page.locator('main input').first()).toBeVisible();
    const widths = await page.locator('main .btn.wide, main input').evaluateAll(all => all.map(e => Math.round(e.getBoundingClientRect().width)));
    expect(widths.length).toBe(4);
    expect(new Set(widths).size, String(width)).toBe(1);
  }
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('something long');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('something long');
});

test('home does not move while it loads', async ({ page }) => {
  await visit(page);
  await page.addInitScript(() => {
    Object.assign(window, { moved: 0 });
    new PerformanceObserver(list => { for (const e of list.getEntries() as (PerformanceEntry & { value: number, hadRecentInput: boolean })[]) if (!e.hadRecentInput) (window as unknown as { moved: number }).moved += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Kitchens open now' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => (window as unknown as { moved: number }).moved), String(width)).toBeLessThan(.1);
  }
});

test('trade-offs between versions are the real differences', async ({ page }) => {
  await visit(page);
  await page.goto('/dish/masala-dosa?d=D9002');
  const trade = page.locator('.trade');
  await expect(trade).toContainText('₹75 less');
  await expect(trade).toContainText(/Regular listing from Dosa Point\s*₹95/);
  await expect(page.getByText(/Portion sizes are not listed/)).toBeVisible();
  await expect(page.locator('.kv li').filter({ hasText: 'Lowest price' })).toContainText('₹95');
});

test('with reduced motion nothing keeps moving', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page);
  await ask(page, 'something spicy');
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations === Infinity).length)).toBe(0);
});
