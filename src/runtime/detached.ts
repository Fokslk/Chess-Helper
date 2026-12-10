import { installedBuild } from './lifetime';
import { streamerKey } from '../settings/streamer';

const recordPrefix = 'chess-helper-detached:';
const panelWidth = 460;
const panelHeight = { min: 560, max: 900, fallback: 800 };

interface DetachedRecord {
  tabId: number;
  windowId: number;
  popupTabId?: number;
  createdAt: number;
}

export function detachedSource(value: string | null): number | undefined {
  if (!value) return undefined;
  const tabId = Number(value);
  return Number.isInteger(tabId) && tabId > 0 && tabId <= 2_147_483_647 ? tabId : undefined;
}

function recordKey(tabId: number) {
  return `${recordPrefix}${tabId}`;
}

function readRecord(value: unknown): DetachedRecord | undefined {
  if (!value || typeof value !== 'object') return;
  const record = value as Record<string, unknown>;
  if (!Number.isInteger(record.tabId) || !Number.isInteger(record.windowId)) return;
  return {
    tabId: record.tabId as number,
    windowId: record.windowId as number,
    popupTabId: Number.isInteger(record.popupTabId) ? (record.popupTabId as number) : undefined,
    createdAt: Number.isFinite(record.createdAt) ? (record.createdAt as number) : 0,
  };
}

async function allRecords(): Promise<DetachedRecord[]> {
  const stored = await chrome.storage.session.get(null);
  return Object.entries(stored)
    .filter(([key]) => key.startsWith(recordPrefix))
    .map(([, value]) => readRecord(value))
    .filter((record): record is DetachedRecord => !!record);
}

async function recordForTab(tabId: number) {
  const stored = await chrome.storage.session.get(recordKey(tabId));
  return readRecord(stored[recordKey(tabId)]);
}

async function recordForWindow(windowId: number) {
  return (await allRecords()).find((record) => record.windowId === windowId);
}

async function liveRecordForTab(tabId: number) {
  const current = await recordForTab(tabId);
  if (!current) return undefined;
  try {
    await chrome.windows.get(current.windowId);
    return current;
  } catch {
    // The window disappeared while the service worker was asleep.
    await forget(tabId);
    return undefined;
  }
}

async function forget(tabId: number) {
  await chrome.storage.session.remove(recordKey(tabId));
}

async function notify(tabId: number, detached: boolean) {
  await chrome.tabs
    .sendMessage(
      tabId,
      { type: 'aca-detached', on: detached, build: installedBuild },
      { frameId: 0 },
    )
    .catch(() => {});
}

async function focusWindow(windowId: number) {
  try {
    await chrome.windows.update(windowId, { focused: true });
    return true;
  } catch {
    return false;
  }
}

async function openDetached(tabId: number, openerWindowId: number) {
  const current = await recordForTab(tabId);
  if (current && (await focusWindow(current.windowId))) {
    return { ok: true, windowId: current.windowId };
  }
  if (current) await forget(tabId);

  const source = await chrome.windows.get(openerWindowId).catch(() => undefined);
  const height = Math.round(
    Math.max(
      panelHeight.min,
      Math.min(panelHeight.max, (source?.height ?? panelHeight.fallback) - 64),
    ),
  );
  // Chrome places the popup in a visible spot. The detached page then moves itself
  // beside the game window when the current screen has room.
  const created = await chrome.windows.create({
    url: `${chrome.runtime.getURL('index.html')}?detached=1&source=${tabId}`,
    type: 'popup',
    width: panelWidth,
    height,
    focused: true,
  });
  const windowId = created?.id;
  if (windowId === undefined) throw new Error('Chrome did not open the private panel.');

  await chrome.storage.session.set({
    [recordKey(tabId)]: {
      tabId,
      windowId,
      popupTabId: created?.tabs?.[0]?.id,
      createdAt: Date.now(),
    } satisfies DetachedRecord,
  });
  await notify(tabId, true);
  return { ok: true, windowId };
}

async function closeDetached(tabId: number, notifyTab = true) {
  const current = await recordForTab(tabId);
  if (current) {
    await forget(tabId);
    await chrome.windows.remove(current.windowId).catch(() => {});
  }
  if (notifyTab) await notify(tabId, false);
  return { ok: true };
}

async function closeAllDetached() {
  const records = await allRecords();
  await Promise.all(
    records.map(async (record) => {
      await forget(record.tabId);
      await chrome.windows.remove(record.windowId).catch(() => {});
    }),
  );
  await Promise.all(records.map((record) => notify(record.tabId, false)));
}

async function focusDetached(tabId: number) {
  const current = await recordForTab(tabId);
  if (!current) return { ok: false };
  if (await focusWindow(current.windowId)) return { ok: true };
  await forget(tabId);
  await notify(tabId, false);
  return { ok: false };
}

export function registerDetached() {
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    const type = message?.type;

    if (type === 'aca-detach-open') {
      const tabId = sender.tab?.id;
      const opener = sender.url || '';
      // Only the embedded panel in the game tab may start a private window.
      if (
        tabId === undefined ||
        !opener.startsWith(chrome.runtime.getURL('index.html')) ||
        !/[?&]embedded=1(?:&|$)/.test(opener)
      )
        return;
      void openDetached(tabId, sender.tab!.windowId).then(respond, (error) =>
        respond({ ok: false, reason: String(error?.message || error) }),
      );
      return true;
    }

    if (type === 'aca-detach-close') {
      const windowId = sender.tab?.windowId;
      if (windowId === undefined) return;
      void recordForWindow(windowId)
        .then(
          (current) =>
            current
              ? closeDetached(current.tabId)
              : {
                  ok: false,
                  reason: 'This private panel is not attached to a game tab.',
                },
          () => ({
            ok: false,
            reason: 'The private panel could not be closed.',
          }),
        )
        .then(respond);
      return true;
    }

    if (type === 'aca-detach-focus') {
      const tabId = sender.tab?.id;
      if (tabId === undefined) return;
      void focusDetached(tabId).then(respond);
      return true;
    }

    if (type === 'aca-detached-status') {
      const tabId = sender.tab?.id;
      if (tabId === undefined || sender.url?.startsWith(chrome.runtime.getURL(''))) return;
      void liveRecordForTab(tabId).then(
        (current) => respond({ detached: !!current }),
        () => respond({ detached: false }),
      );
      return true;
    }

    if (type === 'aca-detached-geometry') {
      const windowId = sender.tab?.windowId;
      const tabId = Number.isInteger(message.targetTabId) ? message.targetTabId : undefined;
      if (windowId === undefined || tabId === undefined) return;
      void (async () => {
        const current = await recordForTab(tabId);
        if (!current || current.windowId !== windowId) return respond({ ok: false });
        const tab = await chrome.tabs.get(tabId).catch(() => undefined);
        if (tab?.windowId === undefined) return respond({ ok: false });
        const source = await chrome.windows.get(tab.windowId).catch(() => undefined);
        if (!source) return respond({ ok: false });
        respond({
          ok: true,
          source: {
            left: source.left,
            top: source.top,
            width: source.width,
            height: source.height,
          },
        });
      })();
      return true;
    }
  });

  chrome.windows.onRemoved.addListener((windowId) => {
    void recordForWindow(windowId).then((current) => {
      if (!current) return;
      void forget(current.tabId).then(() => notify(current.tabId, false));
    });
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void closeDetached(tabId, false);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[streamerKey]?.newValue === true) void closeAllDetached();
  });
}
