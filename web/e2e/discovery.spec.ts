import { expect, test, type Page } from '@playwright/test';
import { call, fits, healthy, visit } from './helpers.ts';

/* What the developer found by hand on 24 December: search, the way back, addresses, estimates and what a check may claim. */
const field = (page: Page) => page.getByRole('combobox', { name: 'Search dishes and kitchens' });
const height = (page: Page) => page.evaluate(() => Math.round(scrollY));
const slow = (page: Page, ms: number) => page.route(/\/api\/(foods|restaurants)/, async r => { await new Promise(d => setTimeout(d, ms)); await r.continue().catch(() => {}); });

test('typing finds dishes and kitchens apart, and an emptied field ends the search at once', async ({ page }) => {
  await visit(page);
  await field(page).pressSequentially('dos');
  const list = page.getByRole('listbox', { name: 'Suggestions' });
  await expect(list.getByRole('group', { name: 'Dishes' }).getByRole('option')).toHaveCount(2);
  await expect(list.getByRole('group', { name: 'Kitchens' }).getByRole('option')).toHaveText(/Dosa Point/);
  await healthy(page);
  expect(new URL(page.url()).pathname, 'nothing was submitted').toBe('/');
  // Arrow keys move, Escape closes and keeps the words, Enter opens what is marked.
  await field(page).press('ArrowDown');
  await expect(field(page)).toHaveAttribute('aria-activedescendant', (await list.getByRole('option').first().getAttribute('id'))!);
  await field(page).press('Escape');
  await expect(list).toHaveCount(0);
  await expect(field(page)).toHaveValue('dos');
  await field(page).press('ArrowDown');
  await field(page).press('ArrowUp');
  await field(page).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dosa Point');
  // On Explore the page follows the words, and chosen filters stay when the words go.
  await page.goto('/explore?max_price=150');
  await expect(page.locator('.card').first()).toBeVisible();
  const all = await page.locator('.card').count();
  await field(page).fill('MASALA');
  await expect(page).toHaveURL(/max_price=150.*query=MASALA/);
  await expect(page.locator('.card h3')).toHaveText(['Masala Dosa', 'Mysore Masala Dosa']);
  await field(page).fill('');
  await expect(page).toHaveURL(/\/explore\?max_price=150$/, { timeout: 150 });
  await expect(page.locator('.card')).toHaveCount(all);
  await field(page).fill('dosa');
  await field(page).press('Enter');
  await expect(page).toHaveURL(/max_price=150.*query=dosa/);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(field(page)).toBeFocused();
  await expect(page).toHaveURL(/\/explore\?max_price=150$/);
  // The address is the search: a link fills the field, and going back empties it.
  await page.goto('/explore');
  await field(page).fill('idli');
  await field(page).press('Enter');
  await page.locator('.card h3 a').first().click();
  await expect(field(page)).toHaveValue('');
  await page.goBack();
  await expect(field(page)).toHaveValue('idli');
});

test('a late answer to an earlier word never replaces the newer one', async ({ page }) => {
  await visit(page);
  await page.goto('/explore');
  await expect(page.locator('.card').first()).toBeVisible();
  let early = 0;
  await page.route(/\/api\/foods\?.*query=bu(&|$)/, async r => { early++; await new Promise(d => setTimeout(d, 1500)); await r.continue().catch(() => {}); });
  await field(page).fill('bu');
  await expect.poll(() => early).toBeGreaterThan(0);
  await field(page).fill('idli');
  await expect(page.locator('.card h3')).toHaveText(['Idli Sambar']);
  await page.waitForTimeout(1700);
  await expect(page.locator('.card h3')).toHaveText(['Idli Sambar']);
  await expect(page.locator('.sugg').getByRole('option')).toHaveText(/Idli Sambar/);
});

test('an empty result says which of four things is true', async ({ page }) => {
  await visit(page, { avoid: ['Peanut'] });
  const none = page.locator('.none');
  await page.goto('/explore?query=gulab&cuisine=South%20Indian&max_price=150');
  await expect(none).toContainText('Gulab Jamun can be ordered now, but not with South Indian.');
  await expect(page.getByText(/No kitchen .* lists/)).toHaveCount(0);
  await none.getByRole('button', { name: 'Remove South Indian' }).click();
  await expect(page).toHaveURL(/query=gulab.*max_price=150/);
  await expect(page.locator('.card h3')).toHaveText(['Gulab Jamun']);
  // A person's own limit is named. Nothing here offers to drop it.
  await page.goto('/explore?query=lemon');
  await expect(none).toContainText('Lemon Rice is on a menu here, but it lists peanut, which you avoid. Your limits stay on.');
  await expect(none.getByRole('button', { name: /remove|clear/i })).toHaveCount(0);
  await page.goto('/explore?query=pizza&cuisine=South%20Indian');
  await expect(none).toContainText('Nothing is called “pizza” in Pune');
  // Only a kitchen has the name, or only a dish has it.
  await page.goto('/explore?query=tandoor');
  await expect(page.locator('.called .kit')).toHaveCount(1);
  await expect(page.locator('.card')).toHaveCount(0);
  await page.goto('/explore?query=idli&show=kitchens');
  await none.getByRole('button', { name: 'See 1 dish' }).click();
  await expect(page.locator('.card')).toHaveCount(1);
});

test.describe('the way back', () => {
  test.use({ viewport: { width: 1280, height: 560 } });
  const cases: [string, string, string, string][] = [['Home', '/?look=rated', '.disc .card h3 a', 'Home'], ['Explore with filters', '/explore?max_price=300&mode=lowest_price', '.card h3 a', 'Explore'], ['results', '/explore?query=masala', '.card h3 a', 'results'],
    ['a comparison on Home', '/?compare=masala-dosa', '.after a.btn', 'Home'], ['a kitchen', '/restaurant/R901?find=a', '.mg h2 a', 'restaurant']];
  for (const [name, path, link, called] of cases) test(`from a dish to ${name} keeps the search and the place`, async ({ page }) => {
    await visit(page);
    await page.goto(path);
    const from = page.locator(link).last();
    for (const way of ['link', 'browser', 'cold'] as const) {
      await from.scrollIntoViewIfNeeded();
      await page.evaluate(() => scrollBy(0, 60));
      await page.waitForTimeout(150);
      const place = () => from.evaluate(e => Math.round(e.getBoundingClientRect().top));
      const at = await height(page), top = await place();
      expect(at).toBeGreaterThan(40);
      await from.press('Enter');
      await expect(page.locator('.dt')).toBeVisible();
      if (!page.url().includes('#')) expect(await height(page)).toBe(0);
      await expect(page.locator('.back')).toHaveText('Back to ' + called);
      // Cold: after a reload nothing is remembered but the address, and the list arrives late.
      if (way === 'cold') { await page.reload(); await expect(page.locator('.dt')).toBeVisible(); await slow(page, 700); }
      if (way === 'browser') await page.goBack(); else await page.locator('.back').click();
      await expect(page).toHaveURL(url => url.pathname + url.search === path);
      await expect(from).toBeVisible();
      await expect.poll(async () => Math.abs(await place() - top), { message: `${way}, from ${at}` }).toBeLessThan(40);
      expect(await height(page)).toBeGreaterThan(40);
    }
  });
  test('a part that loads last, above the place, does not push the page away', async ({ page }) => {
    await visit(page);
    const from = page.locator('.near .kit h3 a').first(), place = () => from.evaluate(e => Math.round(e.getBoundingClientRect().top));
    await expect(page.locator('.versus')).toBeVisible();
    await from.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    const top = await place();
    await from.press('Enter');
    await expect(page.locator('.mg').first()).toBeVisible();
    await page.reload();
    await expect(page.locator('.mg').first()).toBeVisible();
    // The comparison is asked for only after the list has arrived.
    await slow(page, 900);
    await page.goBack();
    await expect(page.locator('.versus')).toBeVisible();
    await page.waitForTimeout(600);
    expect(Math.abs(await place() - top)).toBeLessThan(5);
  });
  test('several dishes later the link still leads to the list, and a shared link leads to Explore', async ({ page }) => {
    await visit(page);
    await page.goto('/explore?query=masala');
    await page.locator('.card h3 a').first().click();
    await page.locator('.kvs a[href^="/dish/"]').last().click();
    await page.locator('.alts h3 a, .kvs a[href^="/dish/"]').first().click();
    await expect(page.locator('.back')).toHaveText('Back to results');
    await page.locator('.back').click();
    await expect(page).toHaveURL(/\/explore\?query=masala$/);
    await expect(page.locator('.card')).toHaveCount(2);
    await page.goto('/dish/masala-dosa');
    await expect(page.locator('.back')).toHaveText('All dishes');
    // A changed record cannot send anyone to another site.
    await page.evaluate(() => sessionStorage.setItem('nivaala.trail', JSON.stringify([[history.state?.key ?? 'default', { from: { to: '//example.org', steps: 1 } }]])));
    await page.addInitScript(() => sessionStorage.setItem('nivaala.trail', JSON.stringify([[history.state?.key ?? 'default', { from: { to: '//example.org', steps: 1 } }]])));
    await page.reload();
    await expect(page.locator('.back')).toHaveAttribute('href', '/explore');
  });
  test('a dish opened from Genie leads back to the conversation and its open comparison', async ({ page }) => {
    await visit(page);
    await page.locator('.hero textarea').fill('something spicy within 400');
    await page.locator('.hero textarea').press('Enter');
    await page.getByRole('button', { name: /^Compare \d/ }).click();
    await page.locator('.versus h3 a[href^="/dish/"]').last().click();
    await expect(page.locator('.back')).toHaveText('Back to Genie');
    await page.locator('.back').click();
    await expect(page.locator('.turn .me')).toContainText('something spicy within 400');
    await expect(page.locator('.versus')).toBeVisible();
  });
});

test('an address that names another city is asked about, and a move takes no old street along', async ({ page }) => {
  await visit(page, { address: null });
  await call(page, 'cart/items', { dish_id: 'D9001', quantity: 1 });
  // The server refuses it by itself, and keeps it only when the person says that it is right.
  const address = '4 Sample Street, Mysuru', refused = await call(page, 'profile', { address }, 'PATCH');
  expect([refused.status, refused.body.code, refused.body.names]).toEqual([409, 'address_city', 'Mysuru']);
  await page.goto('/checkout');
  await expect(page.getByRole('button', { name: /^Place order/ })).toHaveCount(0);
  await page.locator('.loc').click();
  const box = page.getByRole('dialog', { name: 'Where should we deliver?' });
  await box.getByLabel('Address').fill(address);
  await box.getByRole('button', { name: 'Deliver here' }).click();
  await expect(box).toContainText('This address names Mysuru, but the delivery city is Pune.');
  await healthy(page);
  // Nothing on the page says yes to it, and saying yes to the server changes nothing either.
  await expect(box.getByRole('button', { name: /The address is in/ })).toHaveCount(0);
  expect((await call(page, 'profile', { address, address_confirmed: true }, 'PATCH')).status).toBe(409);
  await box.getByLabel('Address').fill('4 Sample Street');
  await box.getByRole('button', { name: 'Deliver here' }).click();
  await expect(page.locator('.loc')).toContainText('4 Sample Street');
  const place = page.getByRole('button', { name: /^Place order/ });
  await expect(place).toBeEnabled();
  // A road named after a city raises no question.
  await page.locator('.loc').click();
  await box.getByLabel('Address').fill('8 Mumbai Highway, Sample Nagar');
  await box.getByRole('button', { name: 'Deliver here' }).click();
  await expect(page.locator('.loc')).toContainText('8 Mumbai Highway');
  await expect(place).toBeEnabled();
  // Moving asks for a new street, says what happens to the order, and changes no order by itself.
  await page.locator('.loc').click();
  await box.getByLabel('City').selectOption('Mumbai');
  await expect(box.getByLabel(/^Address/)).toHaveValue('');
  await expect(box).toContainText('Your order is from a kitchen in Pune, which cannot deliver to Mumbai.');
  await box.getByLabel(/^Address/).fill('5 Sample Street, Delhi');
  await box.getByRole('button', { name: 'Deliver here' }).click();
  await expect(box).toContainText('This address names Delhi, but the delivery city is Mumbai.');
  await box.getByLabel(/^Address/).fill('');
  await box.getByRole('button', { name: 'Deliver here' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This order needs a change');
  const { city, address: left } = (await call(page, 'profile')).body;
  expect([city, left]).toEqual(['Mumbai', null]);
  expect((await call(page, 'cart')).body.cart.items.map((i: { dish_id: string }) => i.dish_id)).toEqual(['D9001']);
});
test('an address saved before the check existed stops the order at checkout until it is corrected', async ({ page }) => {
  await visit(page);
  await call(page, 'cart/items', { dish_id: 'D9001', quantity: 1 });
  await call(page, 'profile', { address: '4 Sample Street' }, 'PATCH');
  // The server's own answers for such a row are tested in tests/release.test.mjs. Here the page gets one of them.
  let open = true;
  const sent: unknown[] = [];
  await page.route('**/api/profile', async route => {
    if (route.request().method() === 'PATCH') { sent.push(route.request().postDataJSON()); open = false; }
    const res = await route.fetch(), body = await res.json();
    await route.fulfill({ response: res, json: { ...body, ...(open ? { address: '4 Sample Street, Mumbai', address_names: { name: 'Mumbai', served: true } } : {}) } });
  });
  await page.goto('/checkout');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Correct your address first');
  await expect(page.locator('main .alert')).toContainText('This address names Mumbai, but the delivery city is Pune.');
  await expect(page.getByRole('button', { name: /^Place order/ })).toHaveCount(0);
  await healthy(page);
  // The warning has the width of the column, not of an icon beside it.
  expect((await page.locator('main .alert').boundingBox())!.width).toBeGreaterThan(280);
  await page.getByRole('button', { name: 'Change the address' }).click();
  const box = page.getByRole('dialog');
  await box.getByLabel('Address').fill('9 Sample Street');
  await box.getByRole('button', { name: 'Deliver here' }).click();
  await expect(page.getByRole('button', { name: /^Place order/ })).toBeEnabled();
  expect(sent).toEqual([{ city: 'Pune', address: '9 Sample Street' }]);
});
test('signing up needs such an address corrected before anything is created', async ({ page }) => {
  await page.goto('/welcome/new');
  await page.getByLabel('Email').fill(`place-${Date.now()}-${Math.random().toString(36).slice(2)}@example.org`);
  await page.getByLabel('Password', { exact: true }).fill('a long test password');
  await page.getByLabel('City').selectOption('Pune');
  await page.getByLabel('Address').fill('4 Sample Street, Mumbai');
  await page.getByLabel('Everything', { exact: true }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('.alert')).toContainText('This address names Mumbai, but the delivery city is Pune.');
  expect((await call(page, 'auth/me')).status).toBe(401);
  await page.getByRole('button', { name: 'Change the address' }).click();
  await page.getByLabel('Address').fill('4 Sample Street');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('.loc')).toContainText('4 Sample Street');
});

test('one estimate everywhere, and the simulation is never called a delivery time', async ({ page }) => {
  await visit(page);
  await page.goto('/dish/idli-sambar');
  const minutes = Number(/Estimated (\d+) minutes/.exec(await page.locator('.known').innerText())![1]);
  await expect(page.locator('.known')).toContainText('measured from the city centre');
  await page.locator('.price').getByRole('button', { name: /^Add/ }).click();
  await expect(page.locator('.ob b')).toBeVisible();
  await page.goto('/checkout');
  const trip = page.locator('.trip');
  await expect(trip.getByRole('heading')).toHaveText(`Estimated delivery: ${minutes} minutes`);
  const [cook, ride, all] = (await trip.locator('li > span').allInnerTexts()).map(t => parseInt(t));
  expect([cook! + ride!, all]).toEqual([minutes, minutes]);
  await expect(trip).toContainText('Orders are simulated. No kitchen cooks and no one delivers.');
  await expect(trip).not.toContainText(/if you order now/);
  // With only a spending limit, only the spending limit is ticked.
  const check = page.locator('.chk');
  await expect(check.getByRole('heading', { level: 2 })).toHaveText('Within your spending limit');
  await expect(check.locator('li.ok')).toHaveCount(1);
  await expect(check.locator('li.nil b')).toHaveText(['No diet set', 'No allergens set']);
  await expect(check).not.toContainText(/you eat everything|allergen[- ]free|\bsafe\b/i);
  await expect(page.locator('.okay')).toHaveText('Within your spending limit');
  await fits(page);
  await healthy(page);
  await page.getByRole('button', { name: /^Place order/ }).click();
  await expect(page.locator('.simu')).toContainText(`about 90 seconds in all. A real trip was estimated at ${minutes} minutes.`);
  await expect(page.locator('.facts2').first()).toContainText(`${minutes} min: ${cook} to cook, ${ride} to travel`);
  await page.getByRole('button', { name: 'Cancel this order' }).click();
  await expect(page.locator('.simu')).toContainText('Orders are simulated.');
});

test('checkout lists each declared allergen with its dish', async ({ page }) => {
  await visit(page, { diet: 'Vegetarian', avoid: ['Peanut'] });
  await call(page, 'cart/items', { dish_id: 'D9001', quantity: 1 });
  await call(page, 'cart/items', { dish_id: 'D9004', quantity: 1 });
  await page.goto('/checkout');
  await expect(page.locator('.chk li.ok')).toHaveCount(3);
  await expect(page.locator('.chk li.nil')).toHaveCount(0);
  await expect(page.locator('.decl li')).toHaveText(['DairyMasala Dosa']);
  await expect(page.locator('.decl')).toContainText('None are listed for Idli Sambar, which is not a promise that there are none.');
});

test('spice and rating filters speak plainly and hold', async ({ page }) => {
  await visit(page);
  await page.goto('/explore');
  await expect(page.locator('.card').first()).toBeVisible();
  const spice = page.getByLabel('Spice', { exact: true }), rating = page.getByLabel('Kitchen rating', { exact: true });
  await expect(spice.locator('option')).toHaveText(['Any spice', 'Not spicy', 'Mild or less', 'Medium or less', 'Spicy', 'Extra spicy']);
  await expect(rating.locator('option')).toHaveText(['Any kitchen rating', 'Kitchen rated 3.5+', 'Kitchen rated 4.0+', 'Kitchen rated 4.5+', 'Kitchen rated 4.7+', 'Kitchen rated 4.9+']);
  await spice.selectOption({ label: 'Not spicy' });
  await expect(page.locator('.card h3')).toHaveText(['Gulab Jamun']);
  await spice.selectOption({ label: 'Extra spicy' });
  await expect(page.locator('.card h3')).toHaveText(['Mysore Masala Dosa']);
  await spice.selectOption({ label: 'Any spice' });
  await rating.selectOption({ label: 'Kitchen rated 4.5+' });
  await expect(page.locator('.card .by')).toHaveText([/Tandoor Lane/, /Tandoor Lane/, /Tandoor Lane/]);
});

test('two quick changes are both kept, even before the page is drawn again', async ({ page }) => {
  await visit(page);
  await page.goto('/explore?min_spice=4');
  await expect(page.locator('.card').first()).toBeVisible();
  await page.evaluate(() => {
    const put = (label: string, text: string) => {
      const list = [...document.querySelectorAll('select')].find(s => s.labels?.[0]?.textContent?.includes(label) || s.getAttribute('aria-label') === label)!;
      list.value = [...list.options].find(o => o.text === text)!.value;
      list.dispatchEvent(new Event('change', { bubbles: true }));
    };
    put('Spice', 'Any spice');
    put('Kitchen rating', 'Kitchen rated 4.5+');
  });
  await expect(page).toHaveURL(/\/explore\?min_rating=4\.5$/);
  await expect(page.locator('.card')).toHaveCount(3);
  // A search sent and wiped in the same moment stays wiped.
  await field(page).fill('dosa');
  await page.evaluate(() => { document.querySelector<HTMLFormElement>('.find')!.requestSubmit(); document.querySelector<HTMLButtonElement>('.wipe')!.click(); });
  await page.waitForTimeout(500);
  await expect(field(page)).toHaveValue('');
  await expect(page).toHaveURL(/\/explore\?min_rating=4\.5$/);
});

test('the words from Home reach Genie as they were written, and long ones are never cut', async ({ page, request }) => {
  await visit(page);
  await expect(page.locator('.hero')).toContainText('Tell Genie what you want. Find meals that fit your budget and preferences.');
  // A model that reads each request gives the search. What is tested is that nothing on the way there or back spoils a broad request.
  const asks: [string, object][] = [['South Indian breakfast, not too spicy', { cuisine: 'South Indian', max_spice: 2 }], ['Hey, it’s raining, can you order something under 500', { min_spice: 2 }], ['Sweet.', { dish: 'gulab jamun' }]];
  for (const [message, search] of asks) {
    await request.post('/__test/model/script', { data: { message, search, text: 'These fit.' } });
    await page.goto('/');
    const sent = page.waitForRequest(r => r.url().endsWith('/api/chat') && r.method() === 'POST');
    await page.locator('.hero textarea').fill(message);
    await page.locator('.hero textarea').press('Enter');
    expect((await sent).postDataJSON().message).toBe(message);
    await expect(page.locator('.doing')).toHaveCount(0, { timeout: 20_000 });
    const turn = page.locator('.turn').last();
    await expect(turn.locator('.me')).toContainText(message);
    await expect(turn.locator('.lead')).toBeVisible();
    await expect(turn.locator('.it')).not.toContainText('could not find');
  }
  await page.goto('/');
  const box = page.locator('.hero textarea'), long = 'a spicy dosa please '.repeat(26).trim();
  await box.fill(long);
  await expect(box).toHaveValue(long);
  await expect(page.locator('.long')).toContainText(`Too long by ${long.length - 500} characters`);
  await expect(page.locator('.hero .send')).toBeDisabled();
  await box.press('Enter');
  expect(new URL(page.url()).pathname).toBe('/');
});
