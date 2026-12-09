import { installedBuild } from './lifetime';

const popup = 'toolbar.html';
const chessHosts = new Set(['lichess.org', 'www.chess.com', 'chess.com']);

function supported(url?: string) {
  if (!url) return false;
  try {
    const destination = new URL(url);
    return destination.protocol === 'https:' && chessHosts.has(destination.hostname);
  } catch {
    return false;
  }
}

async function togglePanel(tabId: number, show = false): Promise<boolean> {
  const expires = Date.now() + 1000;
  let timer: number | undefined;
  try {
    const response = await Promise.race([
      chrome.tabs.sendMessage(
        tabId,
        { type: 'aca-launch-panel', build: installedBuild, show, expires },
        { frameId: 0 },
      ),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(resolve, 1000);
      }),
    ]);
    return response?.build === installedBuild && typeof response.visible === 'boolean';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function showFallback(tabId: number, windowId: number) {
  await chrome.action.setPopup({ tabId, popup });
  try {
    // openPopup is generally available from Chrome 127. Older versions need a window.
    if (chrome.action.openPopup) {
      await chrome.action.openPopup({ windowId });
      return;
    }
  } catch {
    // The action may also be unavailable in Chrome's current toolbar.
  }
  await chrome.windows.create({
    url: chrome.runtime.getURL(`${popup}?tab=${tabId}`),
    type: 'popup',
    width: 360,
    height: 355,
    focused: true,
  });
}

export function registerToolbar() {
  const connections = new Map<number, chrome.runtime.Port>();
  function setConnected(tabId: number, connected: boolean) {
    void chrome.action.setPopup({ tabId, popup: connected ? '' : popup }).catch(() => {});
  }
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'aca-lifetime') return;
    const { sender } = port;
    const tabId = sender?.tab?.id;
    if (
      tabId === undefined ||
      sender?.id !== chrome.runtime.id ||
      sender.frameId !== 0 ||
      !supported(sender.url)
    )
      return;
    port.onMessage.addListener((message) => {
      if (message?.type !== 'aca-toolbar-ready' || message.build !== installedBuild) return;
      connections.set(tabId, port);
      setConnected(tabId, true);
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (connections.get(tabId) !== port) return;
      connections.delete(tabId);
      setConnected(tabId, false);
    });
  });
  chrome.tabs.onUpdated.addListener((tabId, changes) => {
    if (changes.status !== 'loading') return;
    connections.delete(tabId);
    setConnected(tabId, false);
  });
  chrome.tabs.onRemoved.addListener((tabId) => connections.delete(tabId));
  chrome.action.onClicked.addListener((tab) => {
    if (tab.id === undefined) return;
    const tabId = tab.id;
    void togglePanel(tabId)
      .then(async (connected) => {
        if (connected) return;
        await showFallback(tabId, tab.windowId);
      })
      .catch(() => {});
  });
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (
      message?.type !== 'aca-toolbar' ||
      sender.id !== chrome.runtime.id ||
      sender.url?.split(/[?#]/, 1)[0] !== chrome.runtime.getURL(popup)
    )
      return;
    async function handle() {
      const tab = Number.isInteger(message.tabId)
        ? await chrome.tabs.get(message.tabId)
        : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
      if (tab?.id === undefined || !supported(tab.url)) return { view: 'welcome' };
      if (message.action === 'refresh') {
        if (tab.url !== message.url || (tab.pendingUrl && tab.pendingUrl !== tab.url))
          return { view: 'changed' };
        await chrome.tabs.reload(tab.id);
        return { view: 'reloading' };
      }
      if (await togglePanel(tab.id, true)) {
        setConnected(tab.id, true);
        return { view: 'panel' };
      }
      return { view: 'refresh', tabId: tab.id, url: tab.url };
    }
    void handle().then(respond, () => respond({ view: 'error' }));
    return true;
  });
}
