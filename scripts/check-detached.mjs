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
const errors = [];
worker.on('console', (message) => {
  if (message.type() === 'error') errors.push('worker: ' + message.text());
});

await context.route('https://www.chess.com/**', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><body><main><h1>Chess Helper test board</h1></main></body></html>',
  }),
);

const page = await context.newPage();
page.on('pageerror', (error) => errors.push('page: ' + error.message));
page.on(
  'console',
  (message) => message.type() === 'error' && errors.push('console: ' + message.text()),
);
await page.goto('https://www.chess.com/analysis', { waitUntil: 'load' });
await page.waitForSelector('#chess-helper', {
  state: 'attached',
  timeout: 15000,
});
await page.waitForTimeout(1000);

const host = page.locator('#chess-helper');
console.log('initial:', await host.getAttribute('data-detached'));
const panelFrame = page.frames().find((frame) => frame.url().includes('index.html?embedded=1'));
if (!panelFrame) throw new Error('Embedded panel frame was not found.');

const popup = context.waitForEvent('page', { timeout: 10000 });
await panelFrame.getByRole('button', { name: 'Detach panel to a separate window' }).click();
const detached = await popup;
detached.on('pageerror', (error) => errors.push('detached page: ' + error.message));
detached.on(
  'console',
  (message) => message.type() === 'error' && errors.push('detached console: ' + message.text()),
);
await detached.waitForLoadState('domcontentloaded');
await detached.setViewportSize({ width: 460, height: 820 });
await detached.waitForTimeout(1200);
console.log('detached url:', detached.url());
console.log('detached host:', await host.getAttribute('data-detached'));
const text = (await detached.locator('body').innerText()).replace(/\n+/g, ' | ');
console.log('detached panel:', text.slice(0, 260));
await detached.screenshot({ path: 'smoke-detached-panel.png' });
console.log(
  'stored record:',
  await worker.evaluate(async () => {
    const all = await chrome.storage.session.get(null);
    return Object.keys(all).filter((key) => key.startsWith('chess-helper-detached:'));
  }),
);

const closed = detached.waitForEvent('close', { timeout: 10000 });
await detached.getByRole('button', { name: 'Attach panel to the game tab' }).click();
await closed;
await page.waitForTimeout(700);
console.log('after attach:', await host.getAttribute('data-detached'));
console.log(
  'stored after attach:',
  await worker.evaluate(async () => {
    const all = await chrome.storage.session.get(null);
    return Object.keys(all).filter((key) => key.startsWith('chess-helper-detached:'));
  }),
);

const reopened = context.waitForEvent('page', { timeout: 10000 });
await panelFrame.getByRole('button', { name: 'Detach panel to a separate window' }).click();
const second = await reopened;
await second.waitForLoadState('domcontentloaded');
await second.waitForTimeout(600);
console.log('reopened host:', await host.getAttribute('data-detached'));
await second.close();
await page.waitForTimeout(700);
console.log('after window close:', await host.getAttribute('data-detached'));
console.log(
  'stored after window close:',
  await worker.evaluate(async () => {
    const all = await chrome.storage.session.get(null);
    return Object.keys(all).filter((key) => key.startsWith('chess-helper-detached:'));
  }),
);

const third = context.waitForEvent('page', { timeout: 10000 });
await panelFrame.getByRole('button', { name: 'Detach panel to a separate window' }).click();
const duringStreamer = await third;
await duringStreamer.waitForLoadState('domcontentloaded');
const streamerClosed = duringStreamer.waitForEvent('close', { timeout: 10000 });
await worker.evaluate(() => chrome.storage.local.set({ 'chess-helper-streamer': true }));
await streamerClosed;
await page.waitForTimeout(500);
console.log(
  'streamer closes detached:',
  await host.getAttribute('data-detached'),
  '· streamer',
  await host.getAttribute('data-streamer'),
);
await worker.evaluate(() => chrome.storage.local.set({ 'chess-helper-streamer': false }));
await page.waitForTimeout(500);

console.log('errors:', errors.length ? errors : 'none');
await page.screenshot({ path: 'smoke-detached-game.png' });
await context.close();
