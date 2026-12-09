import { chromium } from '@playwright/test';
import path from 'node:path';

const extensionPath = process.env.ACA_EXT || path.resolve('dist');
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  viewport: { width: 1360, height: 900 },
});
const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const id = new URL(worker.url()).host;

const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('page: ' + e.message));
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
await page.goto(`chrome-extension://${id}/index.html`, { waitUntil: 'load' });
await page.waitForTimeout(1500);

console.log('sidebar:\n' + (await page.locator('.sidebar nav').innerText()));
console.log('topbar:', (await page.locator('.topbar').innerText()).replace(/\n/g, ' | '));
console.log('quick lines value:', await page.locator('select[aria-label="Quick MultiPV"]').inputValue());
await page.screenshot({ path: 'smoke-menu.png' });

await page.waitForFunction(
  () => document.querySelectorAll('.variation').length >= 6,
  undefined,
  { timeout: 30000 },
).catch(() => {});
console.log('variation rows:', await page.locator('.variation').count());
await page.screenshot({ path: 'smoke-lines.png' });

const panel = await context.newPage();
panel.on('pageerror', (e) => errors.push('panel page: ' + e.message));
panel.on('console', (m) => m.type() === 'error' && errors.push('panel console: ' + m.text()));
await panel.setViewportSize({ width: 440, height: 820 });
await panel.goto(`chrome-extension://${id}/index.html?embedded=1`, { waitUntil: 'load' });
await panel.waitForTimeout(1800);
console.log('modes:', (await panel.locator('.study-mode-selectors').innerText()).replace(/\n/g, ' | '));
console.log('tabs:', (await panel.locator('.panel-tabs').innerText()).replace(/\n/g, ' | '));
await panel.screenshot({ path: 'smoke-panel-menu.png' });

await panel.getByRole('tab', { name: 'Display' }).click();
await panel.waitForTimeout(350);
console.log('display first row:', (await panel.locator('.float-body').innerText()).split('\n')[0]);
await panel.getByRole('tab', { name: 'Settings' }).click();
await panel.waitForTimeout(350);
console.log('settings heading present:', await panel.getByText('Find settings').isVisible());
await panel.locator('.floating-panel').evaluate((el) => {
  el.style.width = '300px';
});
await panel.waitForTimeout(350);
await panel.screenshot({ path: 'smoke-panel-narrow.png' });

await page.evaluate(async () => {
  await chrome.storage.local.set({ preferences: { multiPv: 3 } });
});
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1200);
console.log(
  'migrated old default:',
  await page.locator('select[aria-label="Quick MultiPV"]').inputValue(),
);

console.log('errors:', errors.length ? errors : 'none');
await context.close();
