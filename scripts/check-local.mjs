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
await page.goto(`chrome-extension://${id}/index.html`, { waitUntil: 'load' });
await page.waitForTimeout(1500);

const sections = ['Overview', 'Analysis', 'Engines', 'Display', 'Settings'];
let all = '';
for (const name of sections) {
  await page
    .locator('nav[aria-label="Main navigation"] button')
    .filter({ hasText: name })
    .first()
    .click();
  await page.waitForTimeout(600);
  const text = await page.locator('main').innerText();
  all += '\n' + text;
  console.log(`\n=== ${name} ===\n` + text.replace(/\n+/g, ' | ').slice(0, 700));
}
const banned = ['Premium', 'premium', 'subscription', 'Subscription', 'Upgrade', 'upgrade', 'chessassist.xyz', 'api.', 'account'];
const hits = banned.filter((word) => all.includes(word));
console.log('\nbanned words present:', hits.length ? hits : 'none');

const api = await page.evaluate(async () => {
  const keys = await chrome.storage.local.get(null).catch(() => ({}));
  return Object.keys(keys).filter((k) => /premium|account|token/i.test(k));
});
console.log('suspicious storage keys:', api.length ? api : 'none');
console.log('errors:', errors.length ? errors : 'none');
await page.screenshot({ path: 'smoke-engine.png', fullPage: false });
await context.close();
