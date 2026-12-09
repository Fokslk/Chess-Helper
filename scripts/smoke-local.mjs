import { chromium } from '@playwright/test';
import path from 'node:path';

const extensionPath = path.resolve('dist');
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [
    `--disable-extensions-except=${extensionPath}`,
    `--load-extension=${extensionPath}`,
  ],
});

const errors = [];
let worker = context.serviceWorkers()[0];
if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(worker.url()).host;
console.log('extension id:', id);

worker.on('console', (m) => {
  if (m.type() === 'error') errors.push('worker console: ' + m.text());
});
worker.on('close', () => console.log('worker closed'));

for (const pagePath of ['index.html', 'toolbar.html', 'privacy.html']) {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${pagePath} pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${pagePath} console: ${m.text()}`);
  });
  await page.goto(`chrome-extension://${id}/${pagePath}`, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const title = await page.title();
  const body = (await page.locator('body').innerText().catch(() => '')).slice(0, 220);
  console.log(`\n== ${pagePath} ==\ntitle: ${title}\nbody: ${body.replace(/\n+/g, ' | ')}`);
  await page.screenshot({ path: `smoke-${pagePath.replace('.html', '')}.png`, fullPage: false });
  await page.close();
}

console.log('\nerrors:', errors.length ? errors : 'none');
await context.close();
