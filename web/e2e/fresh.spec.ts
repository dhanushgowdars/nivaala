import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, shot, visit } from './helpers.ts';

/* The owner's last corrections: what starts on Home is a conversation of its own, and a conversation can be deleted. */
const list = async (page: Page) => (await call(page, 'chat')).body.conversations as { conversation_id: string, title: string }[];
const settled = (page: Page) => expect(page.locator('.doing')).toHaveCount(0, { timeout: 20_000 });
const only = async (page: Page, words: string) => {
  await expect(page).toHaveURL(/\/genie$/);
  await expect(page.locator('.turn')).toHaveCount(1);
  await expect(page.locator('.turn .me')).toHaveText('You said: ' + words);
  await settled(page);
};
const at = (page: Page, hour: string) => page.clock.setFixedTime(new Date(`2026-12-25T${hour}:00:00+05:30`));
/** Reported in the last minutes of that hour, because an older report counts as unknown. */
const sky = (page: Page, hour: string, report: object | null, age = 5) => {
  const now = Date.parse(`2026-12-25T${hour}:00:00+05:30`), when = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
  return page.route('**/api/weather', route => route.fulfill({ json: { city: 'Pune', weather: report && { city: 'Pune', precipitation: 0, observed_at: when(-age - 10), valid_until: when(15 - age),
  source: { name: 'Open-Meteo', url: 'https://open-meteo.com/', licence: 'CC BY 4.0', licence_url: 'https://creativecommons.org/licenses/by/4.0/' }, ...report } } }));
};

test('typed words, ideas, Surprise me and the weather on Home each open a new conversation, once, and the others stay', async ({ page }) => {
  await visit(page);
  await call(page, 'cart/items', { dish_id: 'D9004' });
  const sent: { message: string, conversation_id?: string, reply_to?: string }[] = [];
  page.on('request', r => { if (r.url().endsWith('/api/chat') && r.method() === 'POST') sent.push(r.postDataJSON()); });
  await ask(page, 'kuch spicy dikhao');
  expect((await call(page, 'chat/' + (await list(page))[0]!.conversation_id)).body.turns[0].language).toBe('hi');
  const home = async (press: () => Promise<unknown>) => { await page.getByRole('link', { name: 'Nivaala, home' }).first().click(); await expect(page.locator('.hero')).toBeVisible(); await press(); };
  await home(async () => { await page.locator('.hero textarea').fill('something mild'); await page.locator('.hero textarea').press('Enter'); });
  await only(page, 'something mild');
  await home(() => page.getByRole('button', { name: /^Surprise me/ }).dblclick());
  await only(page, 'Surprise me');
  await expect(page.locator('.turn')).not.toContainText(/lagbhag|Yeh|Aapka/);
  await home(() => page.locator('.wcard').getByRole('button', { name: 'Suggest something now' }).click());
  await expect(page.locator('.turn .me')).toContainText('for this weather');
  await settled(page);
  await expect(page.locator('.lead')).toBeVisible();
  let idea = '';
  await home(async () => { const b = page.locator('.sug button').first(); idea = (await b.textContent())!.trim(); await b.click(); });
  await only(page, idea);
  expect(sent.map(s => s.message)).toEqual(['kuch spicy dikhao', 'something mild', 'Surprise me', sent[3]!.message, idea]);
  expect(sent.every(s => !s.conversation_id && !s.reply_to)).toBe(true);
  expect((await list(page)).length).toBe(5);
  // Inside the conversation it goes on, and an earlier one is resumed where it was.
  await ask(page, 'something cheaper');
  await expect(page.locator('.turn')).toHaveCount(2);
  expect(sent.at(-1)!.conversation_id).toBeTruthy();
  await page.locator('.left').getByRole('button', { name: /^kuch spicy dikhao/ }).click();
  await expect(page.locator('.turn .me')).toHaveText(['You said: kuch spicy dikhao']);
  await ask(page, 'aur dikhao');
  await expect(page.locator('.turn')).toHaveCount(2);
  expect((await list(page)).length).toBe(5);
  expect((await call(page, 'cart')).body.cart.items.map((i: { dish_id: string }) => i.dish_id)).toEqual(['D9004']);
});

test('an earlier conversation that is still being read never takes the place of what was just asked', async ({ page }) => {
  await visit(page);
  await ask(page, 'kuch spicy dikhao');
  const { conversation_id } = (await list(page))[0]!;
  let go = () => {};
  const held = new Promise<void>(done => { go = done; });
  await page.route('**/api/chat/' + conversation_id, async route => { await held; await route.continue(); });
  await page.goto('/');
  await page.getByRole('button', { name: /^Surprise me/ }).click();
  await only(page, 'Surprise me');
  go();
  await page.waitForTimeout(400);
  await only(page, 'Surprise me');
});

test('a conversation is deleted from its menu after a question, the open one too, and nothing else goes', async ({ page }) => {
  await visit(page);
  await call(page, 'cart/items', { dish_id: 'D9004' });
  for (const words of ['something spicy', 'something mild']) { await page.goto('/genie'); await page.locator('.left').getByRole('button', { name: 'New conversation' }).click(); await ask(page, words); }
  const rows = page.locator('.left .ctitle'), side = page.locator('.left');
  await expect(rows).toHaveCount(2);
  const dots = side.getByRole('button', { name: 'Options for something spicy' });
  await dots.click();
  await expect(side.getByRole('menuitem', { name: 'Delete conversation' })).toBeFocused();
  await healthy(page);
  await shot(page, 'delete-menu');
  await page.keyboard.press('Escape');
  await expect(side.getByRole('menu')).toHaveCount(0);
  await expect(dots).toBeFocused();
  const box = page.getByRole('dialog', { name: 'Delete this conversation?' });
  await dots.click();
  await side.getByRole('menuitem').click();
  await expect(box).toContainText('something spicy');
  await healthy(page);
  await shot(page, 'delete-sure');
  await box.getByRole('button', { name: 'Keep it' }).click();
  await expect(rows).toHaveCount(2);
  // Another one than the open one: what is on the page stays.
  await dots.click();
  await side.getByRole('menuitem').click();
  await box.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(rows).toHaveText([/^something mild/]);
  await expect(page.locator('.turn .me')).toContainText('something mild');
  // The open one: the page starts anew, and so it is after a reload.
  await side.getByRole('button', { name: 'Options for something mild' }).click();
  await side.getByRole('menuitem').click();
  await box.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.turn')).toHaveCount(0);
  await expect(side).toContainText('Your conversations will be listed here.');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tell me what you feel like eating' })).toBeVisible();
  await expect(page.locator('.turn')).toHaveCount(0);
  expect(await list(page)).toEqual([]);
  expect((await call(page, 'cart')).body.cart.items.length).toBe(1);
  await ask(page, 'something mild');
  expect((await list(page)).length).toBe(1);
});

test('on a phone the menu works in the list of conversations, and a refused deletion says so', async ({ page }) => {
  await visit(page);
  await ask(page, 'something spicy');
  await page.setViewportSize({ width: 360, height: 740 });
  const show = async () => { await page.getByRole('button', { name: 'Conversations' }).click(); const d = page.getByRole('dialog', { name: 'Conversations' }); await d.getByRole('button', { name: /^Options for/ }).click(); await fits(page); return d; };
  let d = await show();
  await healthy(page);
  await shot(page, 'delete-phone');
  await page.route('**/api/chat/*', route => route.request().method() === 'DELETE' ? route.fulfill({ status: 409, json: { code: 'busy' } }) : route.continue());
  await d.getByRole('menuitem').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('That was not deleted');
  await expect(page.locator('.turn')).toHaveCount(1);
  await page.unroute('**/api/chat/*');
  d = await show();
  await d.getByRole('menuitem').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.turn')).toHaveCount(0);
  expect(await list(page)).toEqual([]);
});

for (const [name, report, label, hour, words] of [
  ['rainy', { sky: 'rainy', condition: 'Rain', temperature: 24 }, 'Good for a rainy lunch', '13', 'Something for this weather'],
  ['hot', { sky: 'hot', condition: 'Clear sky', temperature: 38 }, 'Good for a hot lunch', '13', 'Something for this weather'],
  ['cool', { sky: 'cool', condition: 'Overcast', temperature: 12 }, 'Good for a cool lunch', '13', 'Something for this weather'],
  ['neutral', { sky: 'neutral', condition: 'Overcast', temperature: 26 }, 'Good for the evening', '17', 'A snack for this weather'],
  ['unknown', null, '', '13', 'Lunch for this weather']] as const)
  test(`the weather card says what to eat and asks for it: ${name}`, async ({ page }) => {
    await at(page, hour);
    await sky(page, hour, report);
    await visit(page);
    const card = page.locator('.wcard');
    if (label) { await expect(card.locator('.wideas b')).toHaveText(label); expect(await card.locator('.wideas a').count()).toBeGreaterThan(0); await expect(card).toContainText('Open-Meteo.com'); }
    else { await expect(card).toContainText('No weather for Pune right now'); await expect(card).not.toContainText(/°C|Open-Meteo/); }
    if (name === 'neutral') await expect(card).toContainText('the time of day and not the weather');
    await healthy(page);
    await shot(page, 'weather-' + name);
    await page.setViewportSize({ width: 360, height: 740 });
    await fits(page);
    await shot(page, `weather-${name}-phone`);
    await card.getByRole('button').click();
    await only(page, words);
    await expect(page.locator('.lead')).toBeVisible();
  });

test('a report that is no longer current is not shown as the weather now', async ({ page }) => {
  await at(page, '13');
  await sky(page, '13', { sky: 'rainy', condition: 'Rain', temperature: 24 }, 20);
  await visit(page);
  await expect(page.locator('.wcard')).toContainText('No weather for Pune right now');
  await expect(page.locator('.wcard')).not.toContainText(/°C|Rain/);
});
