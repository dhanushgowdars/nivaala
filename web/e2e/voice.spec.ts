import { expect, test, type Page } from '@playwright/test';
import { ask, call, fits, healthy, visit } from './helpers.ts';

/* A stand-in for the browser's recogniser and voices, moved step by step by the test. No microphone and no speaker is involved,
 * so these tests prove what the page does with speech, and nothing about how well a device hears or sounds. */
type Mic = { started: number, stopped: number, live: boolean, begin(): void, hear(words: string, final?: boolean, confidence?: number): void, end(): void, fail(error: string): void };
declare global { interface Window { mic: Mic, said: { text: string, done(): void }[], quiet: number } }
async function speech(page: Page) {
  await page.addInitScript(() => {
    let now: any;
    window.said = [];
    window.quiet = 0;
    window.mic = { started: 0, stopped: 0, live: false, begin() { now.onstart?.(); },
      hear(words, final = true, confidence = .9) { now.onspeechstart?.(); now.onresult?.({ results: [Object.assign([{ transcript: words, confidence }], { isFinal: final })] }); },
      end() { this.live = false; now.onend?.(); }, fail(error) { now.onerror?.({ error }); this.end(); } };
    class Fake { constructor() { now = this; } start() { window.mic.started++; window.mic.live = true; } stop() { window.mic.stopped++; } abort() { window.mic.live = false; } }
    const synth = { getVoices: () => [{ name: 'Heera', lang: 'en-IN' }], addEventListener() {}, removeEventListener() {}, cancel() { window.quiet++; },
      speak(u: any) { window.said.push({ text: u.text, done: () => u.onend?.() }); } };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} }, configurable: true });
    Object.assign(window, { SpeechRecognition: Fake });
  });
}
const mic = (page: Page, what: 'begin' | 'end') => page.evaluate(w => window.mic[w](), what);
const hear = (page: Page, words: string, final = true, confidence = .9) => page.evaluate(([w, f, c]) => window.mic.hear(w as string, f as boolean, c as number), [words, final, confidence]);
const box = (page: Page) => page.getByRole('dialog', { name: 'Speak to Genie' });
const talk = (page: Page) => page.locator('main').getByRole('button', { name: 'Speak instead' }).click();
/** Every piece ends, one after the other, until nothing more is handed over. */
const finish = (page: Page) => page.evaluate(() => { for (let n = 0; n < window.said.length; n = Math.max(n + 1, window.said.length - 1)) window.said[n]!.done(); });
/** Speaks a whole sentence and stops before anything is sent. */
async function say(page: Page, words: string, final = true, confidence = .9) { await talk(page); await mic(page, 'begin'); await hear(page, words, final, confidence); await mic(page, 'end'); }

test('every state of the microphone is named, and the words can be corrected before they are sent', async ({ page }) => {
  await speech(page);
  await visit(page);
  await page.goto('/genie');
  await talk(page);
  const title = box(page).getByRole('heading');
  await expect(title).toHaveText('Starting the microphone');
  await expect(page.locator('#heard')).toContainText('may ask for the microphone');
  await mic(page, 'begin');
  await expect(title).toHaveText('Listening');
  await hear(page, 'kuch meetha', false);
  await expect(title).toHaveText('Hearing you');
  await expect(page.locator('#heard')).toHaveText('kuch meetha');
  // Nothing can be sent while words are still coming.
  await expect(box(page).getByRole('button', { name: 'Send to Genie' })).toHaveCount(0);
  await box(page).getByRole('button', { name: 'Stop' }).click();
  await expect(title).toHaveText('Working out the words');
  expect(await page.evaluate(() => window.mic.stopped)).toBe(1);
  await hear(page, 'kuch meetha 250 tak');
  await mic(page, 'end');
  await expect(title).toHaveText('Is this right?');
  await expect(title).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.turn')).toHaveCount(0);
  await healthy(page);
  await box(page).getByRole('textbox', { name: 'What was heard' }).fill('kuch meetha 150 tak');
  await box(page).getByRole('button', { name: 'Send to Genie' }).click();
  await expect(page.locator('.me')).toContainText('kuch meetha 150 tak');
  await expect(page.locator('.taste')).toContainText('Up to ₹150');
});

test('a spoken yes counts only when it was heard clearly and sent', async ({ page }) => {
  await speech(page);
  await visit(page);
  expect((await call(page, 'cart/items', { dish_id: 'D9004', quantity: 1 })).status).toBeLessThan(300);
  await ask(page, 'order it');
  await expect(page.locator('.bill')).toBeVisible();
  const orders = async () => (await call(page, 'orders')).body.total;
  // Half a yes, a doubtful one, and one the page was left with.
  for (const [final, confidence] of [[false, .9], [true, .3]] as const) {
    await say(page, 'yes', final, confidence);
    await expect(page.locator('#vhint')).toContainText('does not take it as a yes');
    const before = await page.locator('.turn').count();
    await box(page).getByRole('button', { name: 'Send to Genie' }).click();
    await expect(page.locator('.turn')).toHaveCount(before + 1);
    await expect(page.locator('.doing')).toHaveCount(0);
    expect(await orders()).toBe(0);
    await expect(page.locator('.bill')).toBeVisible();
  }
  await say(page, 'yes');
  await expect(page.locator('#vhint')).toContainText('A clear yes approves it');
  await box(page).getByRole('button', { name: 'Close' }).click();
  expect(await orders()).toBe(0);
  await say(page, 'yes');
  await box(page).getByRole('button', { name: 'Send to Genie' }).click();
  await expect.poll(orders).toBe(1);
});

test('what goes wrong is said, and typing always works', async ({ page }) => {
  await speech(page);
  await visit(page);
  await page.goto('/genie');
  for (const [error, words] of [['not-allowed', 'microphone is blocked'], ['no-speech', 'Nothing was heard'], ['network', 'cannot be reached'], ['audio-capture', 'No microphone was found']]) {
    await talk(page);
    await page.evaluate(e => window.mic.fail(e), error!);
    await expect(box(page).getByRole('alert')).toContainText(words!);
    await expect(box(page).getByRole('button', { name: 'Send to Genie' })).toHaveCount(0);
    await box(page).getByRole('button', { name: 'Type instead' }).click();
    await expect(box(page)).toHaveCount(0);
    await expect(page.locator('.cbar textarea')).toBeFocused();
  }
  // The connection went in the middle. The words stay, and are marked as doubtful.
  await talk(page);
  await mic(page, 'begin');
  await hear(page, 'masala', false);
  await page.evaluate(() => window.mic.fail('network'));
  await expect(page.locator('#vhint')).toContainText('incomplete or misheard');
  await box(page).getByRole('button', { name: 'Type instead' }).click();
  await expect(page.locator('.cbar textarea')).toHaveValue('masala');
  // Hindi letters are not sent, because Genie cannot read them.
  await say(page, 'कुछ मीठा');
  await expect(page.locator('#vhint')).toContainText('English letters');
  await expect(box(page).getByRole('button', { name: 'Send to Genie' })).toBeDisabled();
  await box(page).getByRole('textbox', { name: 'What was heard' }).fill('kuch meetha');
  await expect(box(page).getByRole('button', { name: 'Send to Genie' })).toBeEnabled();
  // Speaking again starts from nothing.
  await box(page).getByRole('button', { name: 'Speak again' }).click();
  await expect(box(page).getByRole('heading')).toHaveText('Starting the microphone');
  await page.keyboard.press('Escape');
  await expect(box(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.mic.live)).toBe(false);
  await expect(page.locator('.turn')).toHaveCount(0);
});

test('the microphone closes with the page in the background, and after half a minute', async ({ page }) => {
  await speech(page);
  await page.clock.install();
  await visit(page);
  await page.goto('/genie');
  await talk(page);
  await mic(page, 'begin');
  await hear(page, 'yes', false);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  expect(await page.evaluate(() => window.mic.live)).toBe(false);
  await expect(page.locator('#vhint')).toContainText('does not take it as a yes');
  await page.evaluate(() => Object.defineProperty(document, 'hidden', { value: false, configurable: true }));
  await box(page).getByRole('button', { name: 'Speak again' }).click();
  await mic(page, 'begin');
  await page.clock.runFor(31_000);
  await expect(box(page).getByRole('heading')).toHaveText('Working out the words');
  // The browser never answers. The dialog does not wait for ever.
  await page.clock.runFor(7000);
  await expect(box(page).getByRole('alert')).toContainText('Nothing was heard');
  expect(await page.evaluate(() => window.mic.live)).toBe(false);
});

test('reading aloud can be stopped, and gives way to the microphone and to the next message', async ({ page }) => {
  await speech(page);
  await visit(page);
  await page.goto('/genie');
  await page.getByRole('button', { name: 'Read replies aloud' }).click();
  const stop = page.locator('main').getByRole('button', { name: 'Stop reading aloud' }), said = () => page.evaluate(() => window.said.length), last = () => page.evaluate(() => window.said.at(-1)!.text);
  await ask(page, 'masala dosa');
  await expect(stop).toBeVisible();
  // The heading is never alone: the first dish and its price are said in the same breath.
  expect(await last()).toMatch(/^Here is what I found: .*Masala Dosa.*\d+ rupees/);
  expect(await last()).not.toMatch(/[₹×]/);
  await healthy(page);
  const quiet = await page.evaluate(() => window.quiet);
  await stop.click();
  await expect(stop).toHaveCount(0);
  expect(await page.evaluate(() => window.quiet)).toBeGreaterThan(quiet);
  // It ends by itself after the last piece.
  await ask(page, 'idli');
  await expect(stop).toBeVisible();
  await finish(page);
  await expect(stop).toHaveCount(0);
  expect(await last()).toMatch(/\?$/);
  // Genie must not hear itself.
  await ask(page, 'dosa');
  await expect(stop).toBeVisible();
  await talk(page);
  const before = await said();
  await mic(page, 'begin');
  await expect(stop).toHaveCount(0);
  await hear(page, 'vada');
  await mic(page, 'end');
  expect(await said()).toBe(before);
  await box(page).getByRole('button', { name: 'Send to Genie' }).click();
  await expect.poll(said).toBeGreaterThan(before);
  expect(await last()).not.toBe('');
  await page.getByRole('button', { name: 'Read replies aloud', exact: true }).click();
  await expect(stop).toHaveCount(0);
});

test('V-01: a reply can be paused, resumed, heard again and heard later, never twice at once, and ends with the page', async ({ page }) => {
  await speech(page);
  await visit(page);
  // Not read by itself. One press reads this reply.
  await ask(page, 'masala dosa');
  const bar = page.getByRole('group', { name: 'Reading aloud' }), said = () => page.evaluate(() => window.said.map(s => s.text)), press = (name: string) => bar.getByRole('button', { name }).click();
  await expect(bar).toHaveCount(0);
  expect(await said()).toEqual([]);
  const listen = page.getByRole('button', { name: 'Listen' }).last(), top = (await page.locator('.turn').last().locator('.it').boundingBox())!.y;
  // At the beginning of the reply it belongs to, not below its cards.
  expect((await listen.boundingBox())!.y - top).toBeLessThan(40);
  await listen.click();
  await expect(bar.getByRole('status')).toHaveText('Reading aloud');
  // One piece at a time. The next is handed over when the one before has ended.
  const [one, ...others] = await said();
  expect(others).toEqual([]);
  await page.evaluate(() => window.said[0]!.done());
  const all = await said(), two = all[1]!;
  expect(all.length).toBe(2);
  // Paused in the second piece, it goes on with that piece.
  const quiet = await page.evaluate(() => window.quiet);
  await press('Pause');
  await expect(bar.getByRole('status')).toHaveText('Paused');
  expect(await page.evaluate(() => window.quiet)).toBeGreaterThan(quiet);
  await healthy(page);
  await press('Resume');
  expect((await said()).slice(2)).toEqual([two]);
  await press('Start again');
  expect((await said()).at(-1)).toBe(one);
  await finish(page);
  // Everything on the reply was said: each dish, what was checked and the question.
  const whole = (await said()).slice(3).join(' ');
  for (const name of await page.locator('.turn').last().locator('h3').allInnerTexts()) expect(whole).toContain(name.replace(/ \(.*/, ''));
  expect(whole).toMatch(/\?$/);
  await expect(bar.getByRole('status')).toHaveText('Read to the end');
  await press('Read again');
  await expect(bar.getByRole('status')).toHaveText('Reading aloud');
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  // Another page is no place for this voice.
  const before = await page.evaluate(() => window.quiet);
  await page.getByRole('navigation', { name: 'Main, mobile' }).getByRole('link', { name: 'Explore' }).click();
  await expect(bar).toHaveCount(0);
  expect(await page.evaluate(() => window.quiet)).toBeGreaterThan(before);
  await page.goBack();
  await expect(page.locator('.turn').last()).toBeVisible();
  await expect(bar).toHaveCount(0);
});

test('without speech in the browser there is no button that does nothing', async ({ page }) => {
  await page.addInitScript(() => { for (const key of ['SpeechRecognition', 'webkitSpeechRecognition', 'speechSynthesis']) { delete (window as any)[key]; delete Object.getPrototypeOf(window)[key]; } });
  await visit(page);
  await ask(page, 'masala dosa');
  await expect(page.locator('.lead')).toBeVisible();
  await expect(page.getByRole('button', { name: /Speak instead|Read replies aloud|Listen|Stop reading/ })).toHaveCount(0);
});

test('speaking fits a small phone, also on its side', async ({ page }) => {
  await speech(page);
  await visit(page);
  await page.goto('/genie');
  for (const [width, height] of [[320, 568], [390, 844], [667, 375]] as const) {
    await page.setViewportSize({ width, height });
    await say(page, 'kuch accha aur teekha khana dikhao jo tees minute mein aa jaye aur teen sau se kam ho', true, .3);
    await fits(page);
    expect(await box(page).evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
    for (const name of ['Send to Genie', 'Speak again', 'Type instead', 'Close']) {
      const button = box(page).getByRole('button', { name });
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ ratio: .95 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await healthy(page);
    await box(page).getByRole('button', { name: 'Close' }).click();
  }
});

test.describe('on a device with another clock', () => {
  test.use({ timezoneId: 'America/New_York' });
  test('the home page and Genie keep the time of the city, and say when it counted', async ({ page }) => {
    // 21:00 in New York is 7:30 in the morning in Pune.
    await page.clock.setFixedTime('2026-12-25T02:00:00Z');
    await visit(page, { diet: 'Vegetarian' });
    await expect(page.locator('.hi')).toHaveText('Good morning');
    await expect(page.getByRole('tab', { name: 'For breakfast' })).toBeVisible();
    // The server of these tests stands at one in the afternoon. A meal that is named counts before any clock.
    await page.request.post('/__test/model/script', { data: { message: 'warm breakfast for a quiet day', search: {}, text: '' } });
    await ask(page, 'warm breakfast for a quiet day');
    const turn = page.locator('.turn').last(), why = turn.getByText(/^As typical breakfast food, .* came a little higher\.$/);
    await expect(why).toHaveCount(1);
    expect((await why.boundingBox())!.y).toBeLessThan((await turn.locator('.lead').boundingBox())!.y);
    await expect(turn.locator('.lead')).toContainText(/Dosa|Idli/);
    await healthy(page);
    await page.reload();
    await expect(why).toHaveCount(1);
  });
});

test('words spoken on Home open a new conversation, sent once', async ({ page }) => {
  await speech(page);
  await visit(page);
  await ask(page, 'kuch spicy dikhao');
  await page.goto('/');
  await say(page, 'something mild');
  await box(page).getByRole('button', { name: 'Send to Genie' }).click();
  await expect(page).toHaveURL(/\/genie$/);
  await expect(page.locator('.turn .me')).toHaveText(['You said: something mild']);
  await expect(page.locator('.doing')).toHaveCount(0, { timeout: 20_000 });
  expect((await call(page, 'chat')).body.conversations.map((c: { title: string }) => c.title)).toEqual(['something mild', 'kuch spicy dikhao']);
});

test('V-02: a voice that fails, or never says that it has ended, leaves nothing unread', async ({ page }) => {
  // Three real faults of browsers: an online voice without a network, an end that is never announced, and a refusal before the first press.
  await page.addInitScript(() => {
    window.said = [];
    const how = { fail: true, mute: false, refuse: false }, voices = [{ name: 'Neerja Online', lang: 'en-IN', localService: false }, { name: 'Heera', lang: 'en-IN', localService: true }];
    const synth = { speaking: false, pending: false, getVoices: () => voices, addEventListener() {}, removeEventListener() {}, cancel() { this.speaking = false; },
      speak(u: any) { window.said.push({ text: `${u.voice?.name}: ${u.text}`, done: () => u.onend?.() });
        setTimeout(() => { if (how.refuse) return u.onerror?.({ error: 'not-allowed' }); if (how.fail && u.voice?.name !== 'Heera') return u.onerror?.({ error: 'network' }); u.onstart?.(); if (!how.mute) u.onend?.(); }, 20); } };
    Object.assign(window, { how });
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} }, configurable: true });
  });
  await visit(page);
  await ask(page, 'masala dosa');
  const status = page.locator('.voice [role=status]'), said = () => page.evaluate(() => window.said.splice(0).map(s => s.text)), set = (o: object) => page.evaluate(o => Object.assign((window as any).how, o), o);
  await page.getByRole('button', { name: 'Listen' }).last().click();
  await expect(status).toHaveText('Read to the end');
  const all = await said(), read = all.filter(s => s.startsWith('Heera'));
  expect(all[0]).toMatch(/^Neerja Online: Here is what I found/);
  expect(read[0]).toMatch(/^Heera: Here is what I found/);
  expect(read.at(-1)).toMatch(/\?$/);
  // No end is announced, and the browser is silent: the next piece comes by itself.
  await set({ fail: false, mute: true });
  await page.getByRole('button', { name: 'Read again' }).click();
  await expect(status).toHaveText('Read to the end', { timeout: 20_000 });
  expect((await said()).length).toBe(read.length);
  await set({ mute: false, refuse: true });
  await page.getByRole('button', { name: 'Read again' }).click();
  await expect(status).toHaveText('This browser did not read it. Choose another voice in your profile.');
});
