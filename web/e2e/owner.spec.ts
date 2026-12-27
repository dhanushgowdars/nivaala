// What the owner met on the site before 9B. Each of these failed before its fix. Numbers are those of docs/FINAL_ACCEPTANCE_REGISTER.md.
import { expect, test, type Page } from '@playwright/test';
import { ask, visit } from './helpers.ts';

const height = (page: Page) => page.evaluate(() => Math.round(scrollY));
const latest = (page: Page) => page.getByRole('button', { name: 'Latest message' });
for (const [name, size] of [['a desktop', { width: 1440, height: 900 }], ['a phone', { width: 390, height: 800 }]] as const) test(`G-01: typing on ${name} never moves what is being read`, async ({ page }) => {
  await page.setViewportSize(size);
  await visit(page);
  for (const words of ['something spicy', 'a complete meal', 'masala dosa']) await ask(page, words);
  await page.evaluate(() => scrollTo({ top: 200, behavior: 'instant' }));
  await page.mouse.wheel(0, 40);
  await page.waitForTimeout(300);
  const at = await height(page);
  await page.locator('.cbar textarea').click();
  await page.keyboard.type('something cheaper with less spice and quicker than the last one please', { delay: 5 });
  expect(await height(page)).toBe(at);
  await expect(page.locator('.cbar textarea')).toBeFocused();
  // The newest answer is one press away, and the button is gone once it is there.
  await latest(page).click();
  await expect(page.locator('.turn').last()).toBeInViewport();
  await expect(latest(page)).toHaveCount(0);
  // Nothing of the page lies under the message box when it is reached.
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  const [end, bar] = await Promise.all([page.locator('.turn').last().boundingBox(), page.locator('.cbar').boundingBox()]);
  expect(end!.y + end!.height).toBeLessThanOrEqual(bar!.y + 30);
});
test('G-02: coming back to Genie finds the place that was left', async ({ page }) => {
  await visit(page);
  for (const words of ['something spicy', 'a complete meal', 'masala dosa']) await ask(page, words);
  await page.evaluate(() => scrollTo({ top: 340, behavior: 'instant' }));
  await page.waitForTimeout(200);
  // Pressed where it is, as a person does. The test tool's own click would scroll the page up first.
  const press = async (name: string) => { const at = (await page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('link', { name }).boundingBox())!; await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2); };
  await press('Explore');
  await expect(page).toHaveURL(/explore/);
  await press('Genie');
  await expect.poll(() => height(page)).toBe(340);
  await page.reload();
  await expect.poll(() => height(page)).toBe(340);
});
