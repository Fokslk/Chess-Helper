import { chromium } from '@playwright/test';
import path from 'node:path';

const extensionPath = path.resolve('dist');
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
});
const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const id = new URL(worker.url()).host;
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.setViewportSize({ width: 420, height: 780 });
await page.goto(`chrome-extension://${id}/index.html?embedded=1`, { waitUntil: 'load' });
await page.waitForTimeout(2500);
const text = await page.locator('body').innerText();
console.log(text.replace(/\n+/g, ' | ').slice(0, 900));
for (const tab of ['Analysis', 'Display', 'Settings']) {
  await page.getByRole('tab', { name: tab }).click().catch((e) => errors.push('tab ' + tab + ': ' + e.message));
  await page.waitForTimeout(500);
}
await page.screenshot({ path: 'smoke-panel.png' });
console.log('\nerrors:', errors.length ? errors : 'none');
await context.close();
