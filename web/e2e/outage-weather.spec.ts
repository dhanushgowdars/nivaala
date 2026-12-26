import { expect, test } from '@playwright/test';
import { ask, fits, healthy, visit } from './helpers.ts';

// It changes the weather of the city that every other test uses, so it runs after them, with the outage test.
test('an answer that a report shaped names the source beside it', async ({ page }) => {
  await page.request.post('/__test/weather', { data: { city: 'Pune', code: 61, temperature: 24.2, condition: 'Light rain' } });
  await visit(page);
  await ask(page, 'something good for this weather');
  const answer = page.locator('.turn').last();
  await expect(answer).toContainText('Open-Meteo reports light rain and 24 °C in Pune');
  await expect(answer.getByRole('link', { name: 'Open-Meteo.com' })).toBeVisible();
  await expect(answer).toContainText('As of');
  await ask(page, 'a complete meal for this weather');
  await expect(page.locator('.turn').last().locator('.pcard').first()).toBeVisible();
  await expect(page.locator('.turn').last()).toContainText('Open-Meteo reports light rain');
  await expect(page.locator('.turn').last()).toContainText('Medu Vada');
  await expect(page.locator('.turn').last()).not.toContainText('Nothing I found');
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  // The bars lie over whatever is scrolled behind them, so the size of links is measured at the end of the page.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await healthy(page);
  if (process.env.SKY_SHOTS) await page.screenshot({ path: process.env.SKY_SHOTS + '/sky-meal-phone.png', fullPage: true });
  await page.request.post('/__test/weather', { data: { city: 'Pune' } });
});
