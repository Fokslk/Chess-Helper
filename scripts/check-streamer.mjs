import { chromium } from '@playwright/test';
import path from 'node:path';

const extensionPath = process.env.ACA_EXT || path.resolve('dist');
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  viewport: { width: 1280, height: 900 },
});
const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const id = new URL(worker.url()).host;

const commands = await worker.evaluate(() => chrome.commands.getAll());
console.log(
  'shortcut:',
  commands.find((command) => command.name === 'toggle-streamer')?.shortcut || 'unassigned',
);

await context.route('https://www.chess.com/**', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><body><main><h1>Chess Helper test board</h1></main></body></html>',
  }),
);

const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push('page: ' + error.message));
page.on('console', (message) => message.type() === 'error' && errors.push('console: ' + message.text()));
await page.goto('https://www.chess.com/analysis', { waitUntil: 'load' });
await page.waitForSelector('#chess-helper', { state: 'attached', timeout: 15000 });
await page.waitForTimeout(800);

console.log('initial:', await page.locator('#chess-helper').getAttribute('data-streamer'));
await worker.evaluate(() => chrome.storage.local.set({ 'chess-helper-streamer': true }));
await page.waitForTimeout(400);
console.log('enabled:', await page.locator('#chess-helper').getAttribute('data-streamer'));

const tabId = await worker.evaluate(async () => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0]?.id;
});
const build = await worker.evaluate(() => chrome.runtime.getManifest().version_name);
await worker.evaluate(
  ({ tabId, build }) =>
    chrome.tabs.sendMessage(
      tabId,
      { type: 'aca-launch-panel', build, show: true, expires: Date.now() + 1000 },
      { frameId: 0 },
    ),
  { tabId, build },
);
await page.waitForTimeout(500);
console.log('toolbar reset:', await page.locator('#chess-helper').getAttribute('data-streamer'));
console.log(
  'stored:',
  await worker.evaluate(async () => (await chrome.storage.local.get('chess-helper-streamer'))['chess-helper-streamer']),
);

await worker.evaluate(() => chrome.storage.local.set({ 'chess-helper-streamer': false }));
await page.waitForTimeout(400);
console.log('disabled:', await page.locator('#chess-helper').getAttribute('data-streamer'));

console.log('errors:', errors.length ? errors : 'none');
await context.close();
