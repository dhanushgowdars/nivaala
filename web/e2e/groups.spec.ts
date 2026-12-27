import { expect, test, type Browser, type Page } from '@playwright/test';
import { ask, call, fits, healthy, shot, visit } from './helpers.ts';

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
const join = async (page: Page) => { await page.getByRole('button', { name: 'Join the group' }).click(); await expect(page.getByRole('heading', { name: 'Menu for you' })).toBeVisible(); };
const tab = async (page: Page, name: string) => { await page.getByRole('tab', { name }).click(); await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true'); };
const row = (page: Page, name: string) => page.locator('.gmenu article').filter({ has: page.getByRole('heading', { name, exact: true }) });

test('friends choose on their phones, the host sees it, locks, checks out and approves', async ({ page, browser }) => {
  // Each side waits several times for the other's page to ask again.
  test.slow();
  await host(page);
  await page.goto('/orders');
  await page.getByRole('link', { name: 'Start a group order' }).click();
  // Food first: kitchens show what they cook, a menu can be read, and nothing is chosen before a press.
  await expect(page.getByRole('heading', { name: 'What does the group want to eat?' })).toBeVisible();
  await expect(page.locator('.kcard').first()).toContainText(/from ₹\d/);
  await page.getByLabel('Search a dish or a kitchen').fill('dosa');
  await expect(page.locator('.kcard').first()).toContainText('Dosa');
  await expect(page.getByRole('button', { name: 'Start the group' })).toHaveCount(0);
  await healthy(page);
  await page.getByRole('button', { name: /^View menu of/ }).first().click();
  const menu = page.getByRole('dialog');
  await expect(menu.locator('li').first()).toContainText('₹');
  await healthy(page);
  await menu.getByRole('button', { name: /^Choose / }).click();
  await expect(page.getByRole('region', { name: 'Chosen kitchen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start the group' })).toBeVisible();
  await page.getByRole('button', { name: 'Change kitchen' }).click();
  await expect(page.locator('.kcard').first()).toBeVisible();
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
  // Adding the first dish does not turn the page over. What was chosen is one press away.
  await expect(asha.locator('.gleft')).toContainText('1 dish');
  await tab(asha, 'My food');
  await expect(asha.locator('section[aria-labelledby=hmine]')).toContainText('Masala Dosa');
  // A button that passes under a bar in its place is half covered for a moment, which is no small target.
  await asha.evaluate(() => document.querySelectorAll<HTMLElement>('.gbar,.tabbar,.top,.gtabs').forEach(e => { e.style.visibility = 'hidden'; }));
  await healthy(asha);
  await asha.evaluate(() => document.querySelectorAll<HTMLElement>('.gbar,.tabbar,.top,.gtabs').forEach(e => { e.style.visibility = ''; }));
  await fits(asha);
  // The host's page brings it by itself.
  await expect(page.locator('.gpeople')).toContainText('1 × Masala Dosa', { timeout: 20_000 });
  await expect(page.locator('.gpeople')).toContainText('Asha');
  await tab(page, 'Menu');
  await expect(row(page, 'Lemon Rice').getByRole('button', { name: /^Add for everyone/ })).toHaveCount(0);
  await row(page, 'Idli Sambar').getByRole('button', { name: /^Add for everyone/ }).click();
  await tab(page, 'My food');
  await expect(page.locator('section[aria-labelledby=hshared]')).toContainText('Idli Sambar');
  await expect(asha.locator('section[aria-labelledby=hshared]')).toContainText('Idli Sambar', { timeout: 20_000 });
  await expect(asha.locator('section[aria-labelledby=hmine] .sum')).toContainText('₹165');
  // Asha has not said that they are done, so the host is asked first. Waiting changes nothing.
  await page.getByRole('button', { name: 'Lock and review' }).click();
  // They would pay for the shared idli, so nobody can go on without their own yes.
  const early = page.getByRole('dialog', { name: 'Somebody has to agree first' });
  await expect(early).toContainText('Asha');
  await healthy(page);
  await early.getByRole('button', { name: 'All right' }).click();
  // C14: food that is chosen is not a person who is done, so the bar is as empty as the sentence says.
  await expect(page.locator('.gprog')).toContainText('0 of 1 friend is done');
  await expect(page.locator('.segs i')).toHaveCount(1);
  await expect(page.locator('.segs i.ready')).toHaveCount(0);
  await asha.getByRole('button', { name: 'I am done, ₹165' }).click();
  await expect(page.locator('.segs i.ready')).toHaveCount(1, { timeout: 20_000 });
  await expect(asha.getByText('You are done.', { exact: true })).toBeVisible();
  // From the top: a link that is half under the fixed header after a scroll is no small target.
  await asha.evaluate(() => scrollTo(0, 0));
  await healthy(asha);
  await expect(page.getByText('Everybody is done', { exact: true })).toBeVisible({ timeout: 20_000 });
  // C12, C13: the way to split stands over the amounts it leads to, and each way says what it comes to.
  await page.getByRole('button', { name: 'Change how the bill is split' }).click();
  const split = page.getByRole('dialog', { name: 'Who pays what?' });
  await expect(split.getByRole('radio')).toHaveCount(4);
  await expect(split.getByLabel(/^Split equally/)).toBeVisible();
  await expect(split.getByText('You pay the whole ₹210. Nobody else pays anything.')).toBeVisible();
  await healthy(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Lock and review' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(asha.getByText('The host has locked the group')).toBeVisible({ timeout: 20_000 });
  await expect(asha.getByRole('tab', { name: 'Final review' })).toHaveAttribute('aria-selected', 'true');
  await expect(asha.getByRole('button', { name: /^(?:Add|Remove|One )/ })).toHaveCount(0);
  await expect(asha.getByRole('button', { name: /Lock|Check out|Reopen/ })).toHaveCount(0);
  await page.getByRole('link', { name: /^Check out/ }).click();
  await expect(page.getByRole('heading', { name: /^Check the order of/ })).toBeVisible();
  await expect(page.locator('.shares')).toContainText('Asha');
  await expect(page.locator('.chk')).toContainText('Fits the limits of all 2 people');
  await expect(page.locator('.what .stepper')).toHaveCount(0);
  await healthy(page);
  expect((await call(page, 'orders')).body.orders).toEqual([]);
  await page.getByRole('button', { name: 'Place order for ₹210' }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  await expect(page.locator('.shares')).toContainText('Asha');
  await expect(asha.getByText('The host approved this order.')).toBeVisible({ timeout: 20_000 });
  // C08, C09: a friend follows every step by themselves and reads the receipt. The host's own actions stay with the host.
  const number = page.url().split('/').at(-1)!, ahead = (seconds: number) => page.request.post(`/__test/order/${number}/ahead/${seconds}`), track = asha.locator('.gtrack');
  await expect(track.getByRole('listitem')).toHaveText([/Placed/, /Accepted/, /Cooking/, /On the way/, /Delivered/]);
  await ahead(40);
  await expect(track.getByRole('heading', { name: 'Being cooked now' })).toBeVisible({ timeout: 10_000 });
  await ahead(25);
  await expect(track.getByRole('heading', { name: 'On the way to the host' })).toBeVisible({ timeout: 10_000 });
  await expect(track.locator('[aria-current=step]')).toContainText('On the way');
  await expect(asha.locator('.receipt')).toContainText('A group order you are part of, placed by its host');
  await expect(asha.locator('.receipt')).toContainText('1 × Masala Dosa');
  await expect(asha.getByText(number.slice(0, 8))).toBeVisible();
  await expect(asha.getByRole('link', { name: /(?:Open|cancel) the order/ })).toHaveCount(0);
  await expect(asha.getByRole('button', { name: /Cancel|Order again/ })).toHaveCount(0);
  await ahead(40);
  await expect(track.getByRole('heading', { name: 'Delivered' })).toBeVisible({ timeout: 10_000 });
  await healthy(asha);
  await fits(asha);
  await asha.context().close();
});

test('G-05: the host’s own cart is never touched, and a large group order needs two approvals', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await host(page);
  await call(page, 'cart/items', { dish_id: 'D9006' });
  const before = (await call(page, 'cart')).body.cart;
  const { id } = await start(page);
  const dosa = (await call(page, `groups/${id}/menu`)).body.dishes.find((d: { name: string }) => d.name === 'Masala Dosa');
  expect((await call(page, `groups/${id}/items`, { operation: 'add', items: [{ dish_id: dosa.id, quantity: 18, expected_price: dosa.price }] })).status).toBe(200);
  await expect(page.locator('.gpeople')).toContainText('18 × Masala Dosa', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Lock and review' }).click();
  await page.getByRole('link', { name: /^Check out/ }).click();
  await page.getByRole('button', { name: 'Approve ₹2,160' }).click();
  await expect(page.getByRole('heading', { name: 'One more yes for a large order' })).toBeVisible();
  await fits(page);
  expect((await call(page, 'orders')).body.orders).toEqual([]);
  await page.getByRole('button', { name: 'Yes, place this ₹2,160 order' }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
  expect((await call(page, 'cart')).body.cart).toEqual(before);
  await fits(page);
});

test('a withdrawn link leads nowhere, and Genie’s ideas can be added for everyone', async ({ page, browser }) => {
  test.slow();
  await host(page);
  const { link } = await start(page);
  const asha = await friend(browser, link, { avoid: [] });
  await join(asha);
  await expect(page.locator('.gpeople')).toContainText('Asha', { timeout: 20_000 });
  await tab(page, 'My food');
  const ideas = page.getByRole('region', { name: 'For everyone to share', exact: true });
  await expect(ideas).toBeVisible();
  await ideas.getByRole('button', { name: /^Add for everyone/ }).first().click();
  await expect(page.locator('section[aria-labelledby=hshared] .lines li').first()).toBeVisible();
  await healthy(page);
  await tab(page, 'People');
  await page.getByRole('button', { name: 'Withdraw it' }).click();
  await expect(page.getByText('No link works at the moment.')).toBeVisible();
  const late = await (await browser.newContext()).newPage();
  await late.goto(link);
  await expect(late.getByRole('heading', { name: 'This invitation does not work' })).toBeVisible();
  await healthy(late);
  // Only a narrower limit can be said for a group, and it takes food off the menu at once.
  await tab(asha, 'My food');
  await asha.getByRole('button', { name: 'My limits and wishes' }).click();
  await asha.getByLabel('Dairy').check();
  await asha.getByRole('button', { name: 'Save' }).click();
  await expect(asha.getByRole('dialog')).toHaveCount(0);
  await asha.getByRole('button', { name: 'Browse menu' }).click();
  await expect(asha.getByRole('heading', { name: 'Menu for you' })).toBeVisible();
  await expect(row(asha, 'Masala Dosa')).toHaveCount(0);
  await healthy(asha);
  await fits(asha);
  await asha.getByRole('button', { name: 'Leave the group' }).click();
  await asha.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(asha.getByRole('heading', { name: 'Order with friends' })).toBeVisible();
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
  await expect(page.getByRole('region', { name: 'Chosen kitchen' })).toContainText('Udupi Corner');
  await ask(page, 'A complete meal under ₹600');
  // The meal comes along as a suggestion, and is food only after a yes.
  const meal = page.locator('.turn').last().locator('.pcard').first(), dish = (await meal.locator('li h4').first().innerText()).replace(/^\d+ × /, '');
  await meal.getByRole('link', { name: 'Start a group with this meal' }).click();
  await expect(page.locator('.gbring')).toContainText(dish);
  await healthy(page);
  await page.getByLabel('For me', { exact: true }).check();
  await page.getByRole('button', { name: 'Start the group' }).click();
  const brought = page.getByRole('region', { name: 'The meal you brought along' });
  // It is answered where the food is chosen, and every other part of the page leads there.
  await page.getByRole('status').filter({ hasText: 'A meal is suggested to you' }).getByRole('button', { name: 'Look at it' }).click();
  await expect(brought).toContainText(dish);
  await expect(page.locator('section[aria-labelledby=hmine] .sum')).toContainText('₹0');
  await brought.getByRole('button', { name: /^Take this meal/ }).click();
  await expect(brought).toHaveCount(0);
  await expect(page.locator('section[aria-labelledby=hmine] .lines')).toContainText(dish);
  await ask(page, 'how is my group order');
  await expect(page.locator('.turn').last()).toContainText('1 of 1 person has food in it');
  await page.locator('.turn').last().getByRole('link', { name: 'Open the group' }).click();
  await tab(page, 'My food');
  await expect(page.locator('section[aria-labelledby=hmine] .lines')).toContainText(dish);
});

for (const [size, view] of [['a desktop', { width: 1360, height: 900 }], ['a phone', { width: 360, height: 740 }]] as const) test(`a plan for everybody on ${size}: compared, sent, answered by each, and changed only with a word from the host`, async ({ page, browser }) => {
  // Three people, and each waits several times for what another one did.
  test.slow();
  await page.setViewportSize(view);
  await host(page);
  const { link } = await start(page);
  await expect(page.getByRole('heading', { name: 'Genie’s plan for the group' })).toHaveCount(0);
  const asha = await friend(browser, link), sees = asha.getByRole('region', { name: 'Who sees what' });
  await expect(sees).toContainText('Your own spending limit');
  await join(asha);
  const ravi = await friend(browser, link, { name: 'Ravi', diet: 'Everything', avoid: [] });
  await join(ravi);
  await expect(page.locator('.gpeople li')).toHaveCount(3, { timeout: 20_000 });
  const plan = page.getByRole('region', { name: 'Genie’s plan for the group' });
  await tab(page, 'Genie’s plans');
  await plan.getByRole('button', { name: 'Work out a plan' }).click();
  await expect(plan.locator('.gfirst')).toContainText('Udupi Corner');
  await expect(plan.locator('.gfirst')).toContainText('Total for 3 people');
  await expect(plan).not.toContainText(/Asha|Ravi|peanut/i);
  await plan.locator('.galts').getByRole('button', { name: /^Why and what/ }).first().click();
  await healthy(page);
  await fits(page);
  await plan.locator('.gfirst').getByRole('button', { name: /^Suggest this to/ }).click();
  // G-07: the page says what happened, and to how many.
  await expect(plan.getByText('Suggestions are out')).toBeVisible();
  await expect(plan.locator('.ganswers li').filter({ hasText: 'Asha' })).toContainText('Waiting for an answer');
  // Nothing is in the order yet. Each person answers for themselves.
  const mine = asha.getByRole('region', { name: 'Suggested for you' });
  for (const p of [asha, ravi]) await p.getByRole('button', { name: 'Look at it' }).click({ timeout: 20_000 });
  await expect(mine).toBeVisible({ timeout: 20_000 });
  await expect(mine).toContainText('Lists dairy');
  await healthy(asha);
  await fits(asha);
  await expect(page.locator('.gside .sum b')).toHaveText('₹0');
  await mine.getByRole('button', { name: /^Take this meal/ }).click();
  await asha.getByRole('button', { name: /^I am done/ }).click();
  await ravi.getByRole('region', { name: 'Suggested for you' }).getByRole('button', { name: 'No thanks' }).click({ timeout: 20_000 });
  await tab(ravi, 'Menu');
  await row(ravi, 'Lemon Rice').getByRole('button', { name: /^Add Lemon/ }).click();
  await expect(page.getByText('1 of 2 friends are done')).toBeVisible({ timeout: 20_000 });
  // Shared food changes everybody's part, so whoever was done is asked again.
  const shared = page.getByRole('region', { name: 'Suggested for everyone' });
  await tab(page, 'My food');
  await shared.getByRole('button', { name: /^Add for everyone/ }).click();
  await expect(asha.getByText('Something in your part changed.')).toBeVisible({ timeout: 20_000 });
  // From the top: a link that is half under the fixed header after a scroll is no small target.
  await asha.evaluate(() => scrollTo(0, 0));
  await healthy(asha);
  await fits(asha);
  // Another kitchen gives up food that was chosen. The host has to say so, and the people read what happened.
  await tab(page, 'Genie’s plans');
  await plan.getByRole('button', { name: /^Work (?:out a plan|it out again)/ }).click();
  const other = plan.locator('.galts li, .gfirst').filter({ hasText: 'Dosa Point' });
  await other.getByRole('button', { name: /^(?:Suggest this to|Move to)/ }).click();
  const sure = page.getByRole('dialog', { name: 'Go to Dosa Point?' });
  await expect(sure).toContainText('2 people have already chosen food here');
  await healthy(page);
  await sure.getByRole('button', { name: 'Stay here' }).click();
  await expect(page.locator('.ghead')).toContainText('Udupi Corner');
  await other.getByRole('button', { name: /^(?:Suggest this to|Move to)/ }).click();
  await sure.getByRole('button', { name: 'Change the kitchen' }).click();
  await expect(page.locator('.ghead')).toContainText('Dosa Point');
  await tab(ravi, 'My food');
  await expect(ravi.getByText('Your earlier food was taken out.')).toBeVisible({ timeout: 20_000 });
  await expect(ravi.getByRole('region', { name: 'Suggested for you' })).toContainText('1 × Lemon Rice');
  await healthy(ravi);
  await fits(ravi);
  // Whoever is removed knew the link, so there is another one.
  await tab(page, 'People');
  const old = await page.getByLabel('Invitation link').inputValue();
  await page.getByRole('button', { name: 'Remove Ravi' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.locator('.gpeople li')).toHaveCount(2);
  await expect(page.getByLabel('Invitation link')).not.toHaveValue(old);
  const late = await (await browser.newContext()).newPage();
  await late.goto(old);
  await expect(late.getByRole('heading', { name: 'This invitation does not work' })).toBeVisible();
  for (const p of [asha, ravi, late]) await p.context().close();
});

test('G-04: a group may cost more than the host’s saved limit only when the host says so for it', async ({ page }) => {
  await host(page, 1000);
  await page.goto('/group/new?kitchen=R901');
  await page.getByLabel('Most for the whole group').fill('2500');
  const yes = page.getByRole('checkbox', { name: /^Allow up to ₹2,500 for this group only/ });
  await expect(yes).toBeVisible();
  await healthy(page);
  await page.getByRole('button', { name: 'Start the group' }).click();
  await expect(page).toHaveURL(/group\/new/);
  await yes.check();
  await page.getByRole('button', { name: 'Start the group' }).click();
  await expect(page.locator('.gside')).toContainText('Limit for the whole group: ₹2,500');
  expect((await call(page, 'profile')).body.budget).toBe(1000);
});
test('Genie neither shows nor approves the order of a locked group', async ({ page }) => {
  await host(page);
  const { id } = await start(page);
  await tab(page, 'Menu');
  await row(page, 'Idli Sambar').getByRole('button', { name: /^Add Idli/ }).click();
  await page.getByRole('button', { name: 'Lock and review' }).click();
  await expect(page.getByRole('link', { name: /^Check out/ })).toBeVisible();
  await ask(page, 'order it');
  await expect(page.locator('.turn').last().getByRole('button', { name: /^Place order/ })).toHaveCount(0);
  expect((await call(page, 'groups/' + id)).body.group.status).toBe('locked');
  expect((await call(page, 'orders')).body.total).toBe(0);
});

test('G-01, G-02, G-07, G-08: three people in three browsers see who chose what, and never the limits of another', async ({ page, browser }) => {
  test.slow();
  await host(page);
  const { link, id } = await start(page), asha = await friend(browser, link), ravi = await (async () => { await join(asha); const p = await friend(browser, link, { name: 'Ravi', diet: 'Everything', avoid: ['Soy'] }); await join(p); return p; })();
  await row(asha, 'Masala Dosa').getByRole('button', { name: /^Add Masala/ }).click();
  await row(asha, 'Masala Dosa').getByRole('button', { name: /^One more/ }).click();
  await row(ravi, 'Lemon Rice').getByRole('button', { name: /^Add Lemon/ }).click();
  await expect(page.locator('.groster')).toContainText('2 × Masala Dosa', { timeout: 20_000 });
  await expect(page.locator('.groster')).toContainText('1 × Lemon Rice', { timeout: 20_000 });
  await shot(page, 'group-people');
  // Each sees the food and the part of everybody. What others avoid or may spend is in nobody else's page or answer.
  await tab(ravi, 'People');
  await expect(ravi.locator('.groster li').filter({ hasText: 'Asha' })).toContainText('₹240');
  await expect(ravi.locator('.groster')).not.toContainText(/peanut|vegetarian|limit/i);
  const seen = JSON.stringify((await call(ravi, 'groups/' + id)).body.group.people);
  expect(seen).not.toMatch(/budget|allergen"?:\s*\["peanut|diet|proposal/i);
  await asha.getByRole('button', { name: 'See my food and say I am done' }).click();
  await expect(asha.locator('section[aria-labelledby=hmine] .lines')).toContainText('Masala Dosa');
  await asha.getByRole('button', { name: /^I am done/ }).click();
  await expect(page.locator('.groster li').filter({ hasText: 'Asha' })).toContainText('Done', { timeout: 20_000 });
  await tab(page, 'Final review');
  await expect(page.getByRole('region', { name: 'Bill of Asha' })).toContainText('₹240');
  await expect(page.locator('.gchecks')).toContainText('1 of 2 friends done');
  await healthy(page);
  await shot(page, 'group-review');
  // Plans keep what was chosen. With food in front of everybody there is nothing to send, and no button pretends otherwise.
  await tab(page, 'Menu');
  await row(page, 'Idli Sambar').getByRole('button', { name: /^Add Idli/ }).click();
  await tab(page, 'Genie’s plans');
  await page.getByRole('button', { name: 'Work out a plan' }).click();
  await expect(page.locator('.gfirst')).toContainText('nothing to suggest');
  await expect(page.locator('.gfirst').getByRole('button', { name: /^(?:Suggest|Move)/ })).toHaveCount(0);
  await shot(page, 'group-plan');
  // The part of the page is in the address, so a reload comes back to it.
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Genie’s plans' })).toHaveAttribute('aria-selected', 'true');
  await asha.locator('.gbar button').click();
  await expect(asha.getByRole('heading', { name: 'The whole order' })).toBeVisible();
  // The host's own dish arrives first, so that no amount is rolling while colours are measured.
  await expect(asha.locator('.gside')).toContainText('₹440', { timeout: 20_000 });
  await healthy(asha);
  await fits(asha);
  await shot(asha, 'group-phone');
  for (const p of [asha, ravi]) await p.context().close();
});

test('G-09: host and guest write to each other, unread messages are counted, text stays text, and whoever is removed is out', async ({ page, browser }) => {
  test.slow();
  await host(page);
  const { link } = await start(page), asha = await friend(browser, link);
  await join(asha);
  await tab(page, 'Chat');
  await expect(page.getByText('No messages yet.')).toBeVisible();
  await page.getByLabel('Message to the group').fill('Order by one o’clock?');
  await page.getByLabel('Message to the group').press('Enter');
  await expect(page.getByRole('log')).toContainText('Order by one o’clock?');
  await expect(asha.getByRole('tab', { name: 'Chat 1 new' })).toBeVisible({ timeout: 20_000 });
  await asha.getByRole('tab', { name: /^Chat/ }).click();
  await expect(asha.getByRole('log')).toContainText('Host');
  await expect(asha.getByRole('tab', { name: 'Chat', exact: true })).toBeVisible();
  const nasty = '<img src=x onerror="document.title=1"> <b>bold</b> javascript:alert(1)';
  await asha.getByLabel('Message to the group').fill(nasty);
  await asha.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('log')).toContainText(nasty, { timeout: 20_000 });
  expect(await page.locator('.gchat img, .gtext b, .gtext a').count()).toBe(0);
  await expect(page.locator('.gchat li').last()).toContainText('Asha');
  // A lost connection keeps the words, and sending again writes them once.
  await asha.route('**/messages', r => r.abort());
  await asha.getByLabel('Message to the group').fill('No onions please');
  await asha.getByRole('button', { name: 'Send' }).click();
  await expect(asha.getByRole('alert')).toContainText('Not sent');
  await asha.unroute('**/messages');
  await asha.getByRole('button', { name: 'Send' }).click();
  await expect(asha.getByRole('log').getByText('No onions please')).toHaveCount(1);
  await asha.getByLabel('Message to the group').fill('x'.repeat(501));
  await expect(asha.getByRole('alert')).toContainText('Too long by 1');
  await expect(asha.getByRole('button', { name: 'Send' })).toBeDisabled();
  await healthy(page);
  await healthy(asha);
  await fits(asha);
  await shot(page, 'chat');
  await shot(asha, 'chat-phone');
  await tab(page, 'People');
  await page.getByRole('button', { name: 'Remove Asha' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(asha.getByRole('log')).toHaveCount(0, { timeout: 20_000 });
  await asha.context().close();
});

test('9D: a friend from another city says that they know where the food goes, and a dish is shared and paid as the host says', async ({ page, browser }) => {
  test.slow();
  await page.setViewportSize({ width: 1534, height: 729 });
  await host(page);
  const { link } = await start(page), far = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await visit(far);
  await call(far, 'profile', { city: 'Delhi' }, 'PATCH');
  await far.goto(link);
  await far.getByLabel('Your name in the group').fill('Asha');
  const aware = far.getByRole('checkbox', { name: /Pune/ });
  await expect(aware).toBeVisible();
  await healthy(far);
  await fits(far);
  await far.getByRole('button', { name: 'Join the group' }).click();
  await expect(far).toHaveURL(/\/join$/);
  await aware.check();
  await join(far);
  await expect(page.locator('.gpeople li')).toHaveCount(2, { timeout: 20_000 });
  await tab(page, 'Menu');
  await row(page, 'Idli Sambar').getByRole('button', { name: /^Share with some/ }).click();
  const share = page.getByRole('dialog');
  await healthy(page);
  await share.getByRole('radio', { name: /^I pay|^I cover|cover/i }).check();
  await share.getByRole('button', { name: 'Put it on the table' }).click();
  await tab(page, 'My food');
  await expect(page.locator('.gsharedl')).toContainText('Idli Sambar');
  await tab(far, 'My food');
  await expect(far.locator('.gsharedl')).toContainText('Idli Sambar', { timeout: 20_000 });
  await expect(far.locator('section[aria-labelledby=hmine] .sum')).toContainText('₹0');
  await healthy(page);
  await shot(page, 'group-share');
  await far.context().close();
});

test('C18, C21, C22: the menu tells what fits from what is affordable now, by how much, and the summary stays in sight', async ({ page }) => {
  await page.setViewportSize({ width: 1534, height: 729 });
  await host(page);
  const { id } = await start(page);
  const dishes = (await call(page, `groups/${id}/menu`)).body.dishes.sort((a: { price: number }, b: { price: number }) => a.price - b.price), [cheap, dear] = [dishes[0], dishes.at(-1)];
  // As much is left as the cheapest dish costs, so the dearest one is over by the difference.
  expect((await call(page, `groups/${id}/items`, { operation: 'add', items: [{ dish_id: cheap.id, quantity: 1, expected_price: cheap.price }] })).status).toBe(200);
  expect((await call(page, `groups/${id}/budget`, { budget: cheap.price * 2 })).status).toBe(200);
  await page.goto(`/group/${id}?tab=menu`);
  await expect(row(page, dear.name)).toContainText(`₹${dear.price - cheap.price} over what the group has left`);
  await expect(row(page, dear.name).getByRole('button', { name: /^Add / })).toBeDisabled();
  await page.getByLabel(/^Affordable now/).check();
  await expect(row(page, dear.name)).toHaveCount(0);
  await expect(row(page, cheap.name)).toHaveCount(1);
  await healthy(page);
  await page.getByLabel(/^Affordable now/).uncheck();
  await page.mouse.move(500, 500);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
  await expect(page.getByRole('heading', { name: 'Group total' })).toBeInViewport();
});

test('D-01: a group has My food and Menu apart, the menu begins at once, and the summary stays beside both', async ({ page }) => {
  await page.setViewportSize({ width: 1534, height: 729 });
  await host(page);
  const { id } = await start(page), total = page.getByRole('heading', { name: 'Group total' });
  await expect(page.getByRole('tab')).toHaveText(['People', 'My food', 'Menu', 'Genie’s plans', 'Final review', 'Chat']);
  await tab(page, 'My food');
  await expect(page.locator('.gmenu')).toHaveCount(0);
  await expect(total).toBeInViewport();
  await healthy(page);
  await page.getByRole('button', { name: 'Browse menu' }).click();
  await expect(page.getByRole('tab', { name: 'Menu' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Your food', exact: true })).toHaveCount(0);
  await expect(page.locator('.gmenu article').first()).toBeInViewport();
  await expect(total).toBeInViewport();
  await row(page, 'Idli Sambar').getByRole('button', { name: /^Add Idli/ }).click();
  await row(page, 'Idli Sambar').getByRole('button', { name: /^One more/ }).click();
  await expect(page.locator('.gleft')).toContainText('2 dishes');
  // From the end of the menu, the other part begins at its top.
  await page.mouse.move(500, 500);
  await page.mouse.wheel(0, 1500);
  await tab(page, 'My food');
  await expect(page.getByRole('heading', { name: 'Your food', exact: true })).toBeInViewport();
  await expect(page.locator('section[aria-labelledby=hmine] .lines')).toContainText('Idli Sambar');
  await expect(page.locator('section[aria-labelledby=hmine] .sum')).toContainText('₹180');
  expect((await call(page, 'groups/' + id)).body.group.total).toBe(180);
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
});

test('what the food of a person is worth is told from what they pay, and the list of groups names the city', async ({ page, browser }) => {
  await host(page);
  const { link, id } = await start(page), asha = await friend(browser, link);
  await join(asha);
  await row(asha, 'Masala Dosa').getByRole('button', { name: /^Add / }).click();
  await expect(asha.locator('.gleft')).toContainText('1 dish');
  await tab(page, 'Menu');
  await row(page, 'Idli Sambar').getByRole('button', { name: /^Add Idli/ }).click();
  await expect(page.locator('.gleft')).toContainText('1 dish');
  const { version } = (await call(page, 'groups/' + id)).body.group;
  expect((await call(page, `groups/${id}/settle`, { expected_version: version, mode: 'host' })).status).toBe(200);
  await tab(page, 'My food');
  await expect(page.locator('section[aria-labelledby=hmine] .sum')).toContainText('You pay, your food is worth ₹90₹210');
  await tab(page, 'People');
  await expect(page.locator('.groster li').filter({ hasText: 'Meera' }).locator('header')).toContainText('Pays ₹210');
  const locked = (await call(page, 'groups/' + id)).body.group;
  expect((await call(page, `groups/${id}/lock`, { expected_version: locked.version, leave_unfinished: 1 })).status).toBe(200);
  await page.goto(`/group/${id}/checkout`);
  const of = (name: string) => page.locator('.shares li').filter({ hasText: name });
  await expect(of('Meera')).toContainText('Food worth ₹90');
  await expect(of('Meera')).toContainText('Pays ₹210');
  await expect(of('Asha')).toContainText('Food worth ₹120');
  await expect(of('Asha')).toContainText('Pays ₹0');
  await healthy(page);
  await page.goto('/groups');
  await expect(page.locator('.ghist li').first()).toContainText('Udupi Corner, Pune');
});
