import { expect, test, type Page } from '@playwright/test';
import { ask, healthy, visit } from './helpers.ts';

/** What the scripted model writes for one exact message, with pauses in milliseconds. null breaks the connection. */
const plan = (page: Page, message: string, search: object, pieces: (string | number | null)[]) =>
  page.evaluate(body => fetch('/__test/model/script', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(() => {}), { message, search, pieces });
const send = async (page: Page, words: string) => { await page.locator('.cbar textarea').fill(words); await page.locator('.cbar textarea').press('Enter'); };
/** Every text the newest reply has shown, with the time, so a claim that was visible for one frame is found. */
const watch = (page: Page) => page.evaluate(() => {
  const w = window as any;
  w.seen = [];
  new MutationObserver(() => {
    const it = [...document.querySelectorAll('.turn .it')].at(-1), text = it?.querySelector('.say')?.textContent ?? '', working = !!it?.querySelector('.doing');
    const old = w.seen.at(-1);
    if (text !== old?.text || working !== old?.working) w.seen.push({ text, working, at: Math.round(performance.now()) });
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
});
const seen = (page: Page) => page.evaluate(() => (window as any).seen as { text: string, working: boolean, at: number }[]);

test('a checked sentence is on the page while the model is still writing, and nothing is shown twice', async ({ page }, info) => {
  await visit(page);
  await page.goto('/genie');
  const words = 'which dosa would you pick for lunch today and why';
  await plan(page, words, { dish: 'masala dosa' }, ['I would pick the Masala ', 'Dosa. It', 1500, ' is a classic lunch. It is totally pea', 'nut-', 'free and safe.']);
  await watch(page);
  await send(page, words);
  const newest = page.locator('.turn').last();
  await expect(newest.locator('.say')).toHaveText('I would pick the Masala Dosa.');
  // Still at work: the tool's result and the writing step are both there.
  await expect(newest.locator('.doing')).toContainText('Searching restaurants');
  await expect(newest.locator('.doing')).toContainText('Writing the answer');
  await expect(newest.locator('.doing')).toHaveCount(0);
  await expect(newest.locator('.lead h3')).toContainText('Masala Dosa');
  expect((await newest.locator('.say').innerText()).split('I would pick').length).toBe(2);
  const all = await seen(page), first = all.find(s => s.text)!, done = all.find(s => s.text && !s.working)!;
  expect(done.at - first.at).toBeGreaterThan(1200);
  for (const s of all) expect(s.text.replace(/no peanut listed/gi, '')).not.toMatch(/peanut|\bsafe\b(?! )|and safe/i);
  await info.attach('timeline', { body: JSON.stringify(all, null, 1), contentType: 'application/json' });
  console.log(`page: first text ${first.at - all[0]!.at} ms, complete ${done.at - all[0]!.at} ms after sending`);
  await healthy(page);
});

test('an answer that breaks off says so, and shopping goes on', async ({ page }) => {
  await visit(page);
  await page.goto('/genie');
  const words = 'which dosa would you choose for dinner tonight and why';
  await plan(page, words, { dish: 'masala dosa' }, ['I would pick the Masala Dosa. ', 300, 'Masala Dosa is ₹', null]);
  await ask(page, words);
  const newest = page.locator('.turn').last();
  await expect(newest.locator('.say')).toContainText('My answer broke off there.');
  await expect(newest.locator('.lead h3')).toContainText('Masala Dosa');
  await newest.locator('.lead .add').first().click();
  await expect(newest.locator('.lead .stepper b')).toHaveText('1');
});

test('a reload or another page in the middle of an answer loses nothing and repeats nothing', async ({ page }) => {
  await visit(page);
  await page.goto('/genie');
  const words = 'which dosa would you suggest for a long day and why';
  await plan(page, words, { dish: 'masala dosa' }, ['I would pick the Masala Dosa. It', 1500, ' is a classic lunch.']);
  await send(page, words);
  await expect(page.locator('.say')).toHaveText('I would pick the Masala Dosa.');
  await page.locator('header a', { hasText: 'Orders' }).first().click();
  await page.goBack();
  await expect(page.locator('.say')).toContainText('I would pick the Masala Dosa.');
  await page.reload();
  await expect(page.locator('.turn')).toHaveCount(1, { timeout: 12_000 });
  await expect(page.locator('.say')).toContainText('classic lunch');
  await expect(page.locator('.me')).toContainText(words);
});

test('reading aloud says the finished answer once', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'The WebKit build for Windows has no speech synthesis, so the button is not there');
  await page.addInitScript(() => { (window as any).said = []; const s = window.speechSynthesis; if (s) s.speak = u => { (window as any).said.push(u.text); u.dispatchEvent(new Event('end')); }; });
  await visit(page);
  await page.goto('/genie');
  await page.getByRole('button', { name: 'Read aloud' }).click();
  const words = 'which dosa would you have for breakfast and why';
  await plan(page, words, { dish: 'masala dosa' }, ['I would pick the Masala Dosa. It', 900, ' is a classic breakfast.']);
  const said = () => page.evaluate(() => ((window as any).said as string[]).join(' '));
  await send(page, words);
  await expect(page.locator('.say')).toHaveText('I would pick the Masala Dosa.');
  expect(await said()).toBe('');
  await expect(page.locator('.doing')).toHaveCount(0);
  await expect.poll(said).toContain('classic breakfast');
  expect((await said()).split('I would pick').length).toBe(2);
});

test('someone who scrolls during an answer is not pulled back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await visit(page);
  await ask(page, 'masala dosa');
  await ask(page, 'idli');
  const words = 'which dosa would you take to a picnic and why';
  await plan(page, words, { dish: 'masala dosa' }, ['I would pick the Masala Dosa. It', 1500, ' travels nicely.']);
  await send(page, words);
  await expect(page.locator('.turn').last().locator('.say')).toHaveText('I would pick the Masala Dosa.');
  await page.mouse.move(195, 300);
  await page.mouse.wheel(0, -500);
  await page.waitForTimeout(200);
  const at = await page.evaluate(() => scrollY);
  await expect(page.locator('.doing')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(Math.abs(await page.evaluate(() => scrollY) - at)).toBeLessThan(30);
});
