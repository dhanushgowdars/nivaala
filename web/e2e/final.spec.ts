import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

const names = async (page: Page) => (await call(page, 'cart')).body.cart.items.map((i: { name: string }) => i.name);

test('every comparison tab opens its own dish, and going back keeps the tab and the place', async ({ page }) => {
  await visit(page);
  const tabs = page.locator('.pick [role=tab]');
  await expect(tabs.first()).toBeVisible();
  const foods = await tabs.allInnerTexts();
  expect(foods.length).toBeGreaterThan(0);
  for (const [i, food] of foods.entries()) for (const [link, hash] of [['View ' + food, ''], [/^Compare all/, '#compare']] as const) {
    await tabs.nth(i).click();
    await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
    const button = page.locator('.after').getByRole('link', { name: link });
    await button.scrollIntoViewIfNeeded();
    const at = await page.evaluate(() => scrollY);
    await button.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(food);
    expect(new URL(page.url()).hash).toBe(hash);
    if (hash) await expect(page.locator('#compare')).toBeInViewport();
    await page.goBack();
    await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
    await expect.poll(async () => Math.abs(await page.evaluate(() => scrollY) - at)).toBeLessThan(60);
  }
  // A kitchen in the comparison leads to that kitchen.
  const kitchen = page.locator('.vs article h3 a').first(), name = await kitchen.innerText();
  await kitchen.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
});

test('a kitchen has the same sign on every surface, and two kitchens never share one', async ({ page }) => {
  await visit(page);
  const sign = (within: string) => page.locator(within).filter({ hasText: 'Udupi Corner' }).first().locator('.sg').first().evaluate(s => [...s.querySelectorAll('path,rect')].map(e => e.getAttribute('fill')).join());
  await page.goto('/explore?show=kitchens');
  await expect(page.locator('.kit')).toHaveCount(4);
  // The card and the kitchen's own page draw the same front.
  const front = (within: string) => page.locator(within).filter({ hasText: 'Udupi Corner' }).first().locator('.shop').evaluate(s => s.innerHTML);
  const shop = await front('.kit');
  const all = await page.locator('.kit .shop').evaluateAll(list => list.map(s => s.innerHTML));
  expect(new Set(all).size).toBe(4);
  await page.goto('/dish/idli-sambar');
  await expect(page.locator('.maker')).toContainText('Udupi Corner');
  const seen = await sign('.maker');
  // The small sign has the colours of that front.
  for (const colour of new Set(seen.split(','))) expect(shop).toContain(colour);
  await page.getByRole('link', { name: 'View restaurant' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Udupi Corner');
  expect(await front('.rh')).toBe(shop);
  await call(page, 'cart/items', { dish_id: 'D9004' });
  await page.goto('/checkout');
  await expect(page.locator('.what .ofrom')).toContainText('Udupi Corner');
  expect(await sign('.what .ofrom')).toBe(seen);
  await page.getByRole('button', { name: /^Place order/ }).click();
  await expect(page.locator('.what .ofrom')).toContainText('Udupi Corner');
  expect(await sign('.what .ofrom')).toBe(seen);
  await page.goto('/orders');
  await expect(page.locator('.act')).toContainText('Udupi Corner');
  expect(await sign('.act')).toBe(seen);
});

test('versions are grouped by kitchen, sorted on request, and adding one needs no other step', async ({ page }) => {
  await visit(page);
  await page.goto('/explore?query=masala dosa');
  await page.locator('.card').first().hover();
  await page.locator('.card .qa button').first().click();
  const box = page.getByRole('dialog', { name: /Choose your Masala Dosa/ });
  await expect(box.locator('.kv')).toHaveCount(2);
  await box.getByRole('button', { name: 'Price' }).click();
  await expect(box.locator('.kv h3').first()).toHaveText('Dosa Point');
  await box.getByRole('button', { name: 'Rating' }).click();
  await expect(box.locator('.kv h3').first()).toHaveText('Udupi Corner');
  await expect(box.getByRole('button', { name: 'Done' })).toHaveCount(0);
  await box.locator('.kv').first().getByRole('button', { name: /^Add/ }).first().click();
  await expect(box.locator('.dfoot')).toContainText('1 Masala Dosa');
  await expect(box.locator('.kv').first().locator('.stepper')).toHaveCount(1);
  await healthy(page);
});

test('replacing shows both sides, is refused whole or done whole, and never touches placed orders', async ({ page }) => {
  await visit(page);
  await call(page, 'cart/items', { dish_id: 'D9008' });
  const { confirmation_id } = (await call(page, 'orders/preview', {})).body;
  expect((await call(page, 'orders', { confirmation_id })).status).toBeLessThan(300);
  await call(page, 'cart/items', { dish_id: 'D9004', quantity: 2 });
  const open = (await call(page, 'orders/preview', {})).body.confirmation_id;
  await page.goto('/dish/pav-bhaji');
  const add = page.locator('.di').getByRole('button', { name: /^Add/ }), box = page.getByRole('dialog', { name: 'Replace your order?' });
  await add.click();
  await expect(box.locator('.old')).toContainText('Udupi Corner');
  await expect(box.locator('.old')).toContainText('₹180');
  await expect(box.locator('.new')).toContainText('Pav Bhaji');
  await healthy(page);
  // Enter pressed too often keeps the order.
  await expect(box.getByRole('button', { name: 'Keep my order' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(box).toHaveCount(0);
  expect(await names(page)).toEqual(['Idli Sambar']);
  // A failure on the way changes nothing.
  await add.click();
  await expect(box).toBeVisible();
  await page.route('**/api/cart/items', route => route.abort());
  await box.getByRole('button', { name: 'Replace order and add' }).click();
  await expect(page.locator('#toast')).toBeVisible();
  await page.unroute('**/api/cart/items');
  expect(await names(page)).toEqual(['Idli Sambar']);
  if (await box.count()) await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await add.click();
  await box.getByRole('button', { name: 'Replace order and add' }).click();
  await expect.poll(() => names(page)).toEqual(['Pav Bhaji']);
  // What was approved before was another order.
  expect((await call(page, 'orders', { confirmation_id: open })).status).toBeGreaterThanOrEqual(400);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await call(page, 'cart')).body.cart.items.map((i: { name: string, quantity: number }) => [i.name, i.quantity])).toEqual([['Idli Sambar', 2]]);
  expect((await call(page, 'orders')).body.total).toBe(1);
});

test('checkout shows each limit it checked, and says what it cannot know', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, { diet: 'Vegetarian', avoid: ['Peanut'], budget: 300 });
  await call(page, 'cart/items', { dish_id: 'D9004', quantity: 2 });
  await page.goto('/checkout');
  const panel = page.locator('.chk');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText('Passes all 3 of your limits');
  await expect(panel).toContainText('No peanut listed');
  await expect(panel).toContainText('₹120 left');
  await expect(panel).toContainText('not a promise that there are none');
  await expect(panel).not.toContainText(/allergen[- ]free|\bsafe\b/i);
  // On a phone the result stays beside the button, before anyone scrolls.
  await expect(page.getByText('Checked against your limits')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.trip')).toContainText('city centre');
  await fits(page);
  await healthy(page);
  await call(page, 'profile', { allergens: ['peanut'], budget: 100 }, 'PATCH');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This order needs a change');
  await expect(page.locator('.chk.bad')).toContainText('₹80 over');
  await expect(page.getByRole('button', { name: /^Place order/ })).toHaveCount(0);
});

test('ideas for Genie wait for the person, and others come when asked', async ({ page }) => {
  await visit(page);
  await page.goto('/genie');
  const ideas = page.locator('.starters button');
  await expect(ideas).toHaveCount(4);
  // No drawing lies over the words.
  for (const part of ['.hello h2', '.hello p']) expect(await page.locator(part).evaluate(e => { const r = e.getBoundingClientRect(); return [.1, .5, .9].every(y => e.contains(document.elementFromPoint(r.left + 20, r.top + r.height * y))); }), part).toBe(true);
  const first = await ideas.allInnerTexts();
  await page.waitForTimeout(2500);
  expect(await ideas.allInnerTexts()).toEqual(first);
  await page.getByRole('button', { name: 'Show other ideas' }).click();
  await expect.poll(() => ideas.allInnerTexts()).not.toEqual(first);
  await healthy(page);
});

test('a chosen voice is used, remembered, and replaced when a device lacks it', async ({ page }) => {
  await page.addInitScript(() => {
    const voices = [['Microsoft David', 'en-US'], ['Microsoft Ravi', 'en-IN'], ['Microsoft Heera', 'en-IN']].map(([name, lang]) => ({ name, lang, voiceURI: name, default: false, localService: true }));
    const bus = new EventTarget(), said: string[] = [];
    let ready = false;
    // Browsers hand the list over late.
    setTimeout(() => { ready = true; bus.dispatchEvent(new Event('voiceschanged')); }, 400);
    const fake = { getVoices: () => ready ? voices : [], speak: (u: { voice?: { name: string } }) => said.push(u.voice?.name ?? 'none'), cancel() {}, addEventListener: bus.addEventListener.bind(bus), removeEventListener: bus.removeEventListener.bind(bus) };
    Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} }, configurable: true });
    Object.assign(window, { said });
  });
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said.at(-1));
  await visit(page);
  await page.goto('/profile');
  const choice = page.getByRole('combobox', { name: 'Voice for English' }), listen = page.getByRole('button', { name: 'Listen to the English voice' });
  await listen.click();
  await expect.poll(said).toBe('Microsoft Heera');
  await choice.selectOption('Microsoft Ravi');
  await page.reload();
  await expect(choice).toHaveValue('Microsoft Ravi');
  await listen.click();
  await expect.poll(said).toBe('Microsoft Ravi');
  await page.evaluate(() => localStorage.setItem('nivaala.voice', 'Gone'));
  await page.reload();
  await expect(page.locator('.voc').first()).toContainText('cannot be used here');
  await listen.click();
  await expect.poll(said).toBe('Microsoft Heera');
});

test('a closed dialog gives the page back at once, whatever its picture still does', async ({ page }) => {
  await visit(page);
  await page.goto('/explore');
  await page.getByRole('button', { name: /^Pune/ }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const { open, free } = await page.evaluate(() => {
    document.querySelector<HTMLElement>('dialog[open] .dh button[aria-label=Close], dialog[open] .dh .tool')!.click();
    const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    return { open: document.querySelectorAll('dialog[open]').length, free: !hit?.closest('dialog') };
  });
  expect([open, free]).toEqual([0, true]);
  await expect(page.locator('dialog')).toHaveCount(0);
});

test('a cuisine with nothing to order says so and offers others', async ({ page }) => {
  await visit(page);
  const shut = page.locator('.street .off').first();
  await expect(shut).toContainText(/None right now|Nothing fits now/);
  await shut.click();
  await expect(page.locator('.insted button').first()).toBeVisible();
  await page.locator('.insted button').first().click();
  await expect(page.locator('.card').first()).toBeVisible();
});

test('follow-ups in Genie are measured against the dish before, and its cards name the kitchen', async ({ page }) => {
  await visit(page);
  await ask(page, 'something spicy within 400');
  await expect(page.locator('.lead .by a')).toHaveAttribute('href', /\/restaurant\/R90/);
  await page.locator('.lead').getByRole('button', { name: /^Compare/ }).click();
  await expect(page.locator('.vs article').first()).toBeVisible();
  await healthy(page);
});

test('a card stays still under a pointer on its edge', async ({ page }) => {
  await visit(page);
  await page.goto('/explore');
  const card = page.locator('.card').first(), box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2);
  await page.waitForTimeout(700);
  const tops = await card.evaluate(async c => { const out: number[] = []; for (let i = 0; i < 30; i++) { await new Promise(requestAnimationFrame); out.push(c.getBoundingClientRect().top); } return out; });
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(.5);
  expect(tops[0]).toBeLessThan(box.y - 3);
});

test('an undo that is out of date changes nothing', async ({ page }) => {
  await visit(page, { budget: 1000 });
  await call(page, 'cart/items', { dish_id: 'D9004', quantity: 2 });
  const lines = async () => (await call(page, 'cart')).body.cart.items.map((i: { dish_id: string, quantity: number }) => [i.dish_id, i.quantity]);
  await page.goto('/dish/vada-pav');
  await page.locator('.di').getByRole('button', { name: /^Add/ }).click();
  await page.getByRole('button', { name: 'Replace order and add' }).click();
  const undo = page.getByRole('button', { name: 'Undo' });
  await expect(undo).toBeVisible();
  const [[added]] = await lines();
  // The order changes somewhere else, in another tab or by Genie.
  await call(page, 'cart/items', { dish_id: added });
  await undo.click();
  await expect(page.locator('#toast')).toContainText('Your order changed');
  await expect(page.locator('#toast')).not.toContainText('unchanged');
  expect(await lines()).toEqual([[added, 2]]);
  // The same for a removed dish, which used to be added on top.
  await page.goto('/checkout');
  await call(page, 'cart/items', { operation: 'set', dish_id: added, quantity: 1 });
  await page.reload();
  await page.locator('main').getByRole('button', { name: /^(One less|Remove)/ }).first().click();
  await expect(undo).toBeVisible();
  await call(page, 'cart/items', { dish_id: added, quantity: 3 });
  await undo.click();
  await expect(page.locator('#toast')).toContainText('Your order changed');
  expect(await lines()).toEqual([[added, 3]]);
});
