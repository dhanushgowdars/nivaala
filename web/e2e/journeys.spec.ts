import { expect, test } from '@playwright/test';
import { ask, call, openOrder, visit } from './helpers.ts';

test('a new visitor starts with nothing made up', async ({ page }) => {
  await page.goto('/orders');
  await expect(page).toHaveURL(/welcome\?next=%2Forders/);
  await page.getByRole('link', { name: 'Try as a guest' }).click();
  await expect(page.locator('input[name=diet]:checked, input[name=allergens]:checked')).toHaveCount(0);
  // The one value filled in is said out loud and can be changed before anything else happens.
  await expect(page.locator('.cap summary')).toContainText('₹500');
  await page.locator('.cap summary').click();
  await expect(page.getByLabel('Most for one order')).toHaveValue('500');
  await expect(page.getByLabel('City')).toHaveValue('');
  await visit(page);
  await expect(page.getByText('Your usual')).toHaveCount(0);
  await expect(page.locator('.limits')).toHaveCount(0);
  await page.goto('/genie');
  await expect(page.getByRole('heading', { name: 'Tell me what you feel like eating' })).toBeVisible();
  await expect(page.locator('.rail')).toHaveCount(0);
  await expect(page.getByText('Your conversations will be listed here.')).toBeVisible();
  await page.goto('/orders');
  await expect(page.getByRole('heading', { name: 'No orders yet' })).toBeVisible();
});

test('from a spoken-style request to a tracked order, approved in the conversation', async ({ page }) => {
  await visit(page);
  await page.locator('.hero textarea').fill('I want something spicy within ₹300');
  await page.locator('.hero textarea').press('Enter');
  await expect(page).toHaveURL(/genie/);
  await expect(page.locator('.doing')).toContainText(/Searching|Reading|Checking/);
  const lead = page.locator('.lead');
  await expect(lead.getByText('Why this fits')).toBeVisible();
  await lead.getByText('Why this fits').click();
  await expect(lead.locator('.why').getByText(/within your ₹300/)).toBeVisible();
  // An amount said while looking around limits this search. It becomes the limit of the order with the first dish.
  await expect(page.locator('.taste')).toContainText('Up to ₹300, this chat only');
  await expect(page.locator('.limits')).toHaveCount(0);
  // What Genie did is the server's own record of its tool calls.
  await page.getByText(/What Genie did/).click();
  // Names of models and raw arguments are for those who ask for them, and the choice is kept.
  await expect(page.locator('.trace .parts')).toContainText('Read with the help of an AI model.');
  await expect(page.locator('.trace code')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show technical details' }).click();
  await expect(page.locator('.trace code').filter({ hasText: 'search_restaurants' }).first()).toContainText('"min_spice":3');
  await expect(page.locator('.trace .parts')).toContainText(/helped to read your message, \d+ request/);
  await lead.getByRole('button', { name: /^Add/ }).click();
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  await expect(page.locator('.rail .budget')).toContainText('Your limit for this order: up to ₹300');
  await ask(page, 'order it');
  await expect(page.locator('.bill')).toContainText('This check is good for');
  // The person must see what they approve without looking for it.
  await expect(page.locator('.bill').getByRole('button', { name: /^Place order for/ })).toBeInViewport({ ratio: 1 });
  // While Genie waits for an answer, the order beside it does not offer a second way to pay.
  await expect(page.locator('.rail')).toContainText('Waiting for your answer');
  await expect(page.locator('.rail').getByRole('link', { name: 'Check the order' })).toHaveCount(0);
  expect((await call(page, 'orders')).body.total).toBe(0);
  await page.locator('.bill').getByRole('button', { name: /^Place order for/ }).click();
  await expect(page.locator('.oc')).toContainText('Your order is placed');
  await expect(page.locator('.rail')).toHaveCount(0);
  await expect(page.locator('.ob b')).toHaveCount(0);
  await page.getByRole('link', { name: 'Open order' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your order is placed');
  await page.getByRole('button', { name: 'Cancel this order' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Order cancelled');
});

test('ordering by hand, live tracking and order again', async ({ page }) => {
  await visit(page);
  await page.goto('/dish/masala-dosa');
  await expect(page.getByRole('heading', { name: 'Masala Dosa from 2 kitchens' })).toBeVisible();
  await page.locator('.kv').filter({ hasText: 'Udupi Corner' }).getByRole('button', { name: 'Add Masala Dosa, ₹120' }).click();
  await openOrder(page);
  await page.locator('.rail').getByRole('button', { name: 'One more Masala Dosa' }).click();
  await expect(page.locator('.rail .sum')).toContainText('₹240');
  await page.locator('.rail').getByRole('link', { name: 'Check the order' }).click();
  await expect(page.locator('.rcpt')).toContainText('2 × Masala Dosa');
  await page.getByRole('button', { name: 'Place order for ₹240' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your order is placed');
  // Pushed by the server, without a reload.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The kitchen has your order', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Order again' }).click();
  await page.getByRole('dialog', { name: 'Order again' }).getByRole('button', { name: /^Add to my order/ }).click();
  await expect(page.locator('.dock')).toContainText('₹240');
  expect((await call(page, 'orders')).body.total).toBe(1);
});

test('no peanuts, said in chat, holds on every page and stops an open check', async ({ page, context }) => {
  await visit(page);
  await page.goto('/dish/bhel-puri');
  await page.locator('.di').getByRole('button', { name: /^Add/ }).click();
  await openOrder(page);
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  await page.goto('/checkout');
  await expect(page.getByRole('button', { name: /^Place order/ })).toBeVisible();
  const other = await context.newPage();
  await ask(other, 'no peanuts please');
  await expect(other.locator('.rail')).toContainText('lists something you avoid');
  await expect(other.locator('.rail').getByRole('button', { name: 'Check the order' })).toBeDisabled();
  // The page that was already open cannot place it.
  await page.getByRole('button', { name: /^Place order/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/needs a change|again/);
  expect((await call(page, 'orders')).body.total).toBe(0);
  await other.goto('/dish/bhel-puri');
  await expect(other.locator('.di')).toContainText('peanut');
  await expect(other.locator('.di').getByRole('button', { name: /^Add Bhel/ })).toHaveCount(0);
  await other.goto('/restaurant/R902');
  await expect(other.locator('.mg')).not.toHaveCount(0);
  await expect(other.locator('.mg').filter({ hasText: 'Bhel Puri' })).toHaveCount(0);
  // Only the person takes it away again.
  await other.getByRole('button', { name: 'Change', exact: true }).click();
  await other.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(other.locator('.limits')).toHaveCount(0);
  await other.keyboard.press('Escape');
  await expect(other.locator('.mg').filter({ hasText: 'Bhel Puri' })).toHaveCount(1);
});

test('an order above ₹2,000 is approved twice', async ({ page }) => {
  await visit(page, { budget: 4000 });
  await call(page, 'cart/items', { dish_id: 'D9010', quantity: 7 });
  await page.goto('/checkout');
  await page.getByRole('button', { name: 'Approve ₹2,380' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('One more yes for a large order');
  expect((await call(page, 'orders')).body.total).toBe(0);
  await page.getByRole('button', { name: /Yes, place this/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your order is placed');
});

test('another kitchen, a full budget and undo leave the order as it was', async ({ page }) => {
  await visit(page, { budget: 300 });
  await page.goto('/dish/idli-sambar');
  await page.locator('.di').getByRole('button', { name: /^Add/ }).click();
  await openOrder(page);
  await expect(page.locator('.rail .lines li')).toHaveCount(1);
  await page.goto('/dish/vada-pav');
  await page.locator('.di').getByRole('button', { name: /^Add/ }).click();
  await expect(page.getByRole('dialog')).toContainText(/one kitchen/i);
  // What would be lost is listed, and nothing has changed yet.
  await expect(page.getByRole('dialog').locator('.kept')).toContainText('Idli Sambar');
  expect((await call(page, 'cart')).body.cart.items.map((i: { name: string }) => i.name)).toEqual(['Idli Sambar']);
  await page.getByRole('button', { name: 'Keep my order' }).click();
  await expect(page.locator('.rail .lines')).toContainText('Idli Sambar');
  await page.locator('.di').getByRole('button', { name: /^Add/ }).click();
  await page.getByRole('button', { name: 'Replace order and add' }).click();
  await expect(page.locator('.rail .lines')).toContainText('Vada Pav');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.rail .lines')).toContainText('Idli Sambar');
  const more = page.locator('.rail').getByRole('button', { name: 'One more Idli Sambar' });
  await more.click();
  await expect(page.locator('.rail .sum')).toContainText('₹180');
  await more.click();
  await expect(page.locator('.rail .sum')).toContainText('₹270');
  await more.click();
  await expect(page.locator('#toast')).toContainText('over your limit');
  await expect(page.locator('.rail .sum')).toContainText('₹270');
});

test('a lost connection resumes the same message, and a reload brings the conversation back', async ({ page }) => {
  await visit(page);
  const sent: string[] = [];
  let lose = true;
  await page.route('**/api/chat', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    sent.push(route.request().postDataJSON().turn_id);
    if (!lose) return route.continue();
    lose = false;
    // The server gets the message and answers, but the browser never hears it.
    await route.fetch();
    await route.abort('connectionreset');
  });
  await ask(page, 'something spicy');
  await expect(page.locator('.lead')).toBeVisible();
  expect(sent.length).toBe(2);
  expect(new Set(sent).size).toBe(1);
  const { conversations } = (await call(page, 'chat')).body;
  expect(conversations.length).toBe(1);
  expect((await call(page, 'chat/' + conversations[0].conversation_id)).body.turns.length).toBe(1);
  await page.reload();
  await expect(page.locator('.me')).toContainText('something spicy');
  await page.getByRole('button', { name: 'New conversation' }).click();
  await expect(page.getByRole('heading', { name: 'Tell me what you feel like eating' })).toBeVisible();
});

test('signing up from a visit keeps it, and signing in brings it back', async ({ page }) => {
  await visit(page, { avoid: ['Gluten'] });
  await call(page, 'cart/items', { dish_id: 'D9004' });
  await page.goto('/profile');
  await page.getByRole('link', { name: 'Create an account to keep it' }).click();
  const email = crypto.randomUUID() + '@example.org', password = crypto.randomUUID();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByLabel('Address').fill('Test Lane 1');
  await expect(page.getByLabel('Gluten')).toBeChecked();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('.dock')).toContainText('₹90');
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('do not match');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('.dock')).toContainText('₹90');
  await expect(page.locator('.limits')).toContainText('No gluten');
});

test('an access key is shown once, works on MCP and stops when removed', async ({ page, request }) => {
  await visit(page);
  await page.goto('/connect');
  await page.getByLabel('Name').fill('Laptop assistant');
  await page.getByRole('button', { name: 'Create access key' }).click();
  const token = await page.locator('.key code').nth(1).innerText();
  const use = () => request.post('/mcp', { headers: { authorization: 'Bearer ' + token, accept: 'application/json, text/event-stream' }, data: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  expect((await (await use()).json()).result.tools.length).toBe(8);
  await page.reload();
  await expect(page.locator('.keys')).toContainText('Laptop assistant');
  await expect(page.locator('body')).not.toContainText(token);
  await page.getByRole('button', { name: 'Remove Laptop assistant' }).click();
  await expect(page.locator('.keys')).toHaveCount(0);
  expect((await use()).status()).toBe(401);
});

test('spoken words are read back before they are sent', async ({ page }) => {
  await page.addInitScript(() => {
    class Fake { onresult?: (e: unknown) => void; onend?: () => void; stop() {} start() { setTimeout(() => { this.onresult?.({ results: [Object.assign([{ transcript: 'kuch meetha 150 tak' }], { isFinal: true })] }); this.onend?.(); }, 100); } abort() {} }
    Object.assign(window, { SpeechRecognition: Fake });
  });
  await visit(page);
  await page.goto('/genie');
  await page.getByRole('button', { name: 'Speak instead' }).click();
  await expect(page.getByRole('textbox', { name: 'What was heard' })).toHaveValue('kuch meetha 150 tak');
  // This browser offers no microphone level here, so no moving bars are shown.
  await expect(page.locator('.wave.live')).toHaveCount(0);
  await expect(page.locator('.turn')).toHaveCount(0);
  await page.getByRole('button', { name: 'Send to Genie' }).click();
  await expect(page.locator('.me')).toContainText('kuch meetha 150 tak');
  await expect(page.locator('.taste')).toContainText('Up to ₹150');
});

test('filters, search and an impossible request explain themselves', async ({ page }) => {
  await visit(page);
  await page.goto('/explore');
  await expect(page.locator('.card').first()).toBeVisible();
  const all = await page.locator('.card').count();
  await page.getByLabel('Price', { exact: true }).selectOption('150');
  await expect(page).toHaveURL(/max_price=150/);
  await expect.poll(() => page.locator('.card').count()).toBeLessThan(all);
  await page.getByRole('combobox', { name: 'Search dishes and kitchens' }).fill('dosa');
  await page.getByRole('combobox', { name: 'Search dishes and kitchens' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Results for “dosa”');
  // Two dosas. The kitchen called Dosa Point stands apart, and its vada is not called a dosa.
  await expect(page.locator('.card h3')).toHaveText(['Masala Dosa', 'Mysore Masala Dosa']);
  await expect(page.locator('.called .kit h3')).toHaveText(['Dosa Point']);
  await page.goto('/explore?query=pizza');
  await expect(page.getByRole('heading', { name: 'Nothing is called “pizza” in Pune' })).toBeVisible();
  await page.goto('/explore?show=kitchens');
  await expect(page.locator('.kit')).toHaveCount(4);
});
