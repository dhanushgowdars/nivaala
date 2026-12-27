import { mkdirSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

type Visitor = { diet?: string, budget?: number, avoid?: string[], /** null: the visit starts without one, as it does for a real guest. */ address?: string | null };
export async function visit(page: Page, { diet = 'Everything', budget = 800, avoid = [], address = '4 FC Road' }: Visitor = {}) {
  await page.goto('/welcome/guest');
  await page.getByLabel('City').selectOption('Pune');
  await page.getByLabel(diet, { exact: true }).check();
  for (const a of avoid) await page.getByLabel(a, { exact: true }).check();
  await page.locator('.cap summary').click();
  await page.getByLabel('Most for one order').fill(String(budget));
  await page.getByRole('button', { name: 'Show me food' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What are you craving today?');
  if (address) { await call(page, 'profile', { address }, 'PATCH'); await page.goto('/'); await expect(page.locator('.loc')).toContainText(address); }
}
/** The order takes no space until someone opens it. On Genie's own page it is there as soon as it holds food. */
export async function openOrder(page: Page) {
  await expect(page.locator('.ob b')).toBeVisible();
  if (await page.locator('.rail .lines').count() === 0) await page.locator('.ob').click();
  await expect(page.locator('.rail .lines')).toBeVisible();
}
export async function ask(page: Page, words: string) {
  if (!page.url().endsWith('/genie')) await page.goto('/genie');
  await page.locator('.cbar textarea').fill(words);
  await page.locator('.cbar textarea').press('Enter');
  await expect(page.locator('.turn').last().locator('.me')).toContainText(words);
  await expect(page.locator('.doing')).toHaveCount(0, { timeout: 20_000 });
}
/** Changes the cart as the page would, for tests that are about something else. */
export const call = (page: Page, path: string, body?: unknown, method = body ? 'POST' : 'GET') => page.evaluate(async ([path, body, method]) => {
  const res = await fetch('/api/' + path, { method: method as string, headers: { 'Content-Type': 'application/json', 'X-Nivaala': '1' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
}, [path, body, method] as const);
export async function healthy(page: Page) {
  // Colours are measured where things come to rest, not half way through a fade.
  await page.evaluate(() => Promise.race([new Promise(r => setTimeout(r, 2000)), Promise.all(document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished.catch(() => {})))]));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(' | ')}`)).toEqual([]);
}
export async function fits(page: Page) {
  const { wide, view } = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
  expect(wide, page.url()).toBeLessThanOrEqual(view);
}
/** Pictures for a person to look at, only when SHOTS names a folder. */
export const shot = async (page: Page, name: string) => { if (!process.env.SHOTS) return; mkdirSync(process.env.SHOTS, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };
