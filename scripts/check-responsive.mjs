import { chromium } from '@playwright/test';
import path from 'node:path';

const extensionPath = path.resolve('dist');
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  viewport: { width: 900, height: 820 },
});
const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const id = new URL(worker.url()).host;
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`chrome-extension://${id}/index.html`, { waitUntil: 'load' });
await page.waitForTimeout(1200);

const navTextDisplay = () =>
  page.locator('.nav-text').first().evaluate((el) => getComputedStyle(el).display);
console.log('900px nav text:', await navTextDisplay());
console.log('900px buttons:', await page.locator('.sidebar nav button').count());
await page.screenshot({ path: 'smoke-nav-900.png' });

await page.locator('.sidebar nav button[title="Engines"]').click();
await page.waitForTimeout(300);
console.log('900px topbar:', (await page.locator('.topbar').innerText()).replace(/\n/g, ' | '));

await page.setViewportSize({ width: 500, height: 820 });
await page.waitForTimeout(400);
console.log('500px nav text:', await navTextDisplay());
console.log('500px hint display:', await page.locator('.nav-text small').first().evaluate((el) => getComputedStyle(el).display));
console.log('500px group display:', await page.locator('.nav-group').first().evaluate((el) => getComputedStyle(el).display));
await page.screenshot({ path: 'smoke-nav-500.png' });
console.log('errors:', errors.length ? errors : 'none');
await context.close();
