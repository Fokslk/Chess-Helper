import { libraryKey, readLibrary, updateLibrary } from './chess/library';
import { registerToolbar } from './runtime/toolbar-action';
import { registerDetached } from './runtime/detached';
import { registerReviewLibrary } from './review/broker';
import { toggleStreamerMode } from './settings/streamer';
registerReviewLibrary();
registerToolbar();
registerDetached();
chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-streamer') void toggleStreamerMode();
});
let libraryUpdates = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    message?.type !== 'aca-study-library' ||
    !message.change ||
    sender.id !== chrome.runtime.id ||
    !sender.url ||
    sender.url.split(/[?#]/, 1)[0] !== chrome.runtime.getURL('index.html')
  )
    return;
  const work = libraryUpdates.then(async () => {
    const stored = await chrome.storage.local.get(libraryKey);
    const current = readLibrary(stored[libraryKey]);
    const next = updateLibrary(current, message.change);
    if (next !== current) await chrome.storage.local.set({ [libraryKey]: next });
  });
  libraryUpdates = work.catch(() => {});
  void work.then(
    () => respond({ ok: true }),
    () => respond({ ok: false }),
  );
  return true;
});
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    sender.id !== chrome.runtime.id ||
    !sender.tab?.id ||
    !sender.url?.startsWith(chrome.runtime.getURL('index.html'))
  )
    return;
  if (message?.type === 'aca-context' || message?.type === 'aca-overlay') {
    // The embedded panel targets its own game tab. A detached panel names the source tab.
    const targetTabId = Number.isInteger(message.targetTabId)
      ? message.targetTabId
      : sender.tab.id;
    chrome.tabs
      .sendMessage(targetTabId, message, { frameId: 0 })
      .then(async (result) => {
        const targetActive =
          targetTabId === sender.tab?.id
            ? sender.tab?.active
            : (await chrome.tabs.get(targetTabId).catch(() => undefined))?.active;
        respond(message.type === 'aca-context' ? { ...result, activeTab: targetActive } : result);
      })
      .catch(() =>
        respond({
          allowed: false,
          reason: 'Board connection unavailable.',
          platform: 'unknown',
          orientation: 'white',
        }),
      );
    return true;
  }
});
