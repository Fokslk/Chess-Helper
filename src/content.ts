import { installedBuild, RuntimeLifetime } from './runtime/lifetime';
import { readContext, getBoard } from './platforms/adapters';
import { overlaySvg, whitePercent } from './rendering/overlay';
import { defaults, sanitize } from './settings/storage';
import { streamerKey, streamerModeFrom } from './settings/streamer';
import type { Analysis, Settings } from './types';
import { defaultLayout, panelKey, panelRect, sanitizeLayout } from './panel/layout';
import { PositionTracker, type NativePosition } from './chess/recognition';
import { ReviewObservation } from './review/observe';
// Ask the preceding injection to release its own resources before mounting ours.
document.dispatchEvent(new CustomEvent('aca-content-dispose'));
document.getElementById('aca-runtime-notice')?.remove();
const lifetime = new RuntimeLifetime((reason) => {
  host?.remove();
  host = undefined;
  frame = undefined;
  analysis = undefined;
  document.dispatchEvent(new CustomEvent('aca-native-stop'));
  if (reason) {
    const notice = document.createElement('button');
    notice.id = 'aca-runtime-notice';
    notice.textContent = 'Chess Helper · connection ended';
    notice.title = reason;
    notice.style.cssText =
      'position:fixed;right:12px;bottom:12px;z-index:2147483646;padding:7px 10px;background:#25201b;color:#eee4d2;border:1px solid #68513a;border-radius:6px;font:12px system-ui';
    notice.onclick = () => {
      notice.textContent = reason;
      notice.onclick = () => notice.remove();
    };
    document.documentElement.append(notice);
  }
});
const eventOptions = { signal: lifetime.events.signal };
document.addEventListener('aca-content-dispose', () => lifetime.dispose(), eventOptions);
const tracker = new PositionTracker();
const gameRecords = new ReviewObservation();
lifetime.track(() => gameRecords.dispose());
let nativePosition: NativePosition | undefined;
document.addEventListener(
  'aca-native-position',
  (event) => {
    const detail = (event as CustomEvent).detail;
    if (typeof detail !== 'string' || detail.length > 1500000) return;
    try {
      const value = JSON.parse(detail);
      if (typeof value?.url !== 'string' || typeof value?.boardId !== 'string') return;
      const invalid = ['fen', 'pgn', 'initialFen', 'error'].find(
        (key) => value[key] !== undefined && typeof value[key] !== 'string',
      );
      nativePosition = {
        url: value.url,
        boardId: value.boardId,
        board: event.target instanceof HTMLElement ? event.target : undefined,
        fen: typeof value.fen === 'string' ? value.fen : undefined,
        pgn: typeof value.pgn === 'string' ? value.pgn : undefined,
        initialFen: typeof value.initialFen === 'string' ? value.initialFen : undefined,
        sans: Array.isArray(value.sans) && value.sans.length <= 4000 ? value.sans : undefined,
        fens: Array.isArray(value.fens) && value.fens.length <= 4001 ? value.fens : undefined,
        orientation: ['white', 'black'].includes(value.orientation) ? value.orientation : undefined,
        variant:
          typeof value.variant === 'string'
            ? value.variant
            : value.variant === undefined
              ? undefined
              : 'unknown',
        error: invalid
          ? `Native ${invalid} metadata is not text.`
          : typeof value.error === 'string'
            ? value.error.slice(0, 1000)
            : undefined,
      };
    } catch {
      /* Malformed page-world data cannot supply a position. */
    }
  },
  eventOptions,
);
document.dispatchEvent(new CustomEvent('aca-native-request'));
let layout = { ...defaultLayout };
let loaded = false;
let saveTimer: ReturnType<typeof setTimeout>;
function persistLayout(immediate = false) {
  clearTimeout(saveTimer);
  if (immediate) {
    void lifetime.run(() =>
      chrome.storage.local.set({ [panelKey(location.hostname)]: { ...layout } }),
    );
    return;
  }
  saveTimer = setTimeout(
    () =>
      void lifetime.run(() => chrome.storage.local.set({ [panelKey(location.hostname)]: layout })),
    150,
  );
}
let settings: Settings = { ...defaults };
let streamerMode = false;
let detachedMode = false;
let analysis: Analysis | undefined;
let host: HTMLDivElement | undefined;
let frame: HTMLIFrameElement | undefined;
let panelRoot: ShadowRoot | undefined;
let resizeShield: HTMLDivElement | undefined;
function endResize() {
  if (resizeShield) persistLayout(true);
  resizeShield?.remove();
  resizeShield = undefined;
}
let overlay: HTMLDivElement | undefined;
let bar: HTMLDivElement | undefined;
let lastAllowed = false;
let lastFen = '';
let packetAt = 0;
let overlayError = false;
let verified: { board: HTMLElement; url: string; fen: string; at: number } | undefined;
function context() {
  if (
    nativePosition?.board &&
    (!nativePosition.board.isConnected || nativePosition.url !== location.href)
  )
    nativePosition = undefined;
  const frameRect = frame?.getBoundingClientRect();
  const panelViewport =
    frameRect?.width && frameRect.height
      ? { width: frameRect.width, height: frameRect.height }
      : undefined;
  const url = new URL(location.href);
  const c = {
    ...readContext(document, url, nativePosition, tracker),
    reviewGame: gameRecords.current(url),
    build: installedBuild,
    panel: { ...layout },
    panelViewport,
  };
  if (!(c.platform === 'lichess' ? settings.lichess : settings.chesscom)) {
    c.allowed = false;
    c.reason = 'Platform integration is switched off.';
    if (c.diagnostics) c.diagnostics.availability = 'integration-disabled';
  } else if (
    c.diagnostics?.boardState === 'not-detected' &&
    (c.platform === 'lichess' || c.platform === 'chesscom')
  ) {
    const site = c.platform === 'lichess' ? 'Lichess' : 'Chess.com';
    c.reason = `${site} is connected, but no board is present. Open a chess board, or refresh once if you already see one.`;
  }
  const board = getBoard(document);
  const now = Date.now();
  if (c.allowed && c.fen && board) {
    verified = { board, url: location.href, fen: c.fen, at: now };
  } else if (
    c.diagnostics?.availability === 'position-blocked' &&
    (c.diagnostics.positionState === 'pieces-unavailable' ||
      c.diagnostics.positionState === 'placement-mismatch') &&
    verified?.board === board &&
    verified?.url === location.href &&
    now - verified.at < 1200
  ) {
    // Keep the worker warm while pieces settle. Publication still requires a verified board.
    return { ...c, settlingFen: verified.fen };
  } else verified = undefined;
  if (c.diagnostics) {
    const currentPacket = c.allowed && analysis?.fen === c.fen && Date.now() - packetAt < 4000;
    c.diagnostics.analysisFen = currentPacket ? analysis?.fen : undefined;
    c.diagnostics.overlay = !c.allowed
      ? 'No analysis output: ' + c.reason
      : !settings.enabled || settings.overlayMode === 'hidden'
        ? 'Hidden by analysis or overlay settings'
        : !currentPacket
          ? 'Waiting for engine recommendations'
          : overlayError
            ? 'Overlay rendering failed'
            : `${overlay?.querySelectorAll('[data-arrow]').length || 0} arrows rendered · ${overlay?.querySelectorAll('[data-hint]').length || 0} piece or square hints${bar?.style.display === 'block' ? ' · evaluation bar visible' : ''}`;
  }
  return c;
}
function position() {
  if (!lifetime.alive()) return;
  const c = context();
  const board = getBoard(document);
  gameRecords.inspect(c, nativePosition, board);
  if (host) {
    host.dataset.streamer = streamerMode ? 'on' : 'off';
    host.dataset.detached = detachedMode ? 'on' : 'off';
  }
  if (lastAllowed && !c.allowed && !c.settlingFen)
    frame?.contentWindow?.postMessage({ type: 'aca-board-unavailable' }, lifetime.origin);
  if (lastFen !== c.fen || !c.allowed || !settings.enabled) analysis = undefined;
  lastFen = c.fen || '';
  lastAllowed = c.allowed || !!c.settlingFen;
  // A private panel is a separate window. Keep the game feed clean while it owns the analysis.
  if (streamerMode || detachedMode) {
    if (overlay) {
      overlay.style.display = 'none';
      overlay.innerHTML = '';
    }
    if (bar) bar.style.display = 'none';
    if (frame) frame.style.display = 'none';
    return;
  }
  if (!board || !c.allowed) {
    if (overlay) {
      overlay.style.display = 'none';
      overlay.innerHTML = '';
    }
    if (bar) bar.style.display = 'none';
  }
  if (frame) {
    const r = panelRect(
      layout,
      { width: innerWidth, height: innerHeight },
      board?.getBoundingClientRect(),
    );
    Object.assign(frame.style, {
      left: `${r.x}px`,
      top: `${r.y}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      display: layout.visible ? 'block' : 'none',
    });
  }
  if (!board || !host) return;
  const rect = board.getBoundingClientRect();
  const current = c.allowed && Date.now() - packetAt < 4000 ? analysis : undefined;
  if (overlay) {
    Object.assign(overlay.style, {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      display: c.allowed ? 'block' : 'none',
    });
    overlayError = false;
    try {
      // The board overlay follows the configured line count (1-6), not the old three-arrow cap.
      const markup = overlaySvg(current, settings, c.orientation, 'aca-host');
      if (overlay.innerHTML !== markup) overlay.innerHTML = markup;
    } catch {
      overlay.innerHTML = '';
      overlayError = true;
    }
  }
  if (bar) {
    const white = whitePercent(current);
    const pct = c.orientation === 'white' ? white : 100 - white;
    Object.assign(bar.style, {
      left: `${Math.max(0, rect.left - 15)}px`,
      top: `${rect.top}px`,
      width: '13px',
      height: `${rect.height}px`,
      display:
        rect.left >= 13 &&
        c.allowed &&
        settings.enabled &&
        settings.overlayMode !== 'hidden' &&
        settings.evaluationBar &&
        current?.variations[0]
          ? 'block'
          : 'none',
      background: `linear-gradient(to top, ${c.orientation === 'white' ? '#edf1ed' : '#242b28'} ${pct}%, ${c.orientation === 'white' ? '#242b28' : '#edf1ed'} ${pct}%)`,
    });
  }
}
function applyDetached(on: boolean) {
  if (detachedMode === on) {
    position();
    return;
  }
  detachedMode = on;
  frame?.contentWindow?.postMessage({ type: 'aca-host-detached', detached: on }, lifetime.origin);
  if (!on) mount();
  position();
}
function mount() {
  if (!loaded || !lifetime.alive()) return;
  if (host) {
    if (!host.isConnected) document.documentElement.append(host);
    return;
  }
  host = document.createElement('div');
  host.id = 'chess-helper';
  const root = host.attachShadow({ mode: 'closed' });
  panelRoot = root;
  const style = document.createElement('style');
  style.textContent =
    ':host{all:initial}iframe{box-sizing:border-box;position:fixed;border:0;border-radius:12px;z-index:2147483646;background:transparent} .overlay,.bar{position:fixed;pointer-events:none!important;z-index:2147483645}.bar{border:1px solid #4a5550;border-radius:4px;overflow:hidden}.resize-shield{position:fixed;inset:0;z-index:2147483647;cursor:nwse-resize;touch-action:none}';
  root.append(style);
  overlay = document.createElement('div');
  overlay.className = 'overlay';
  bar = document.createElement('div');
  bar.className = 'bar';
  frame = document.createElement('iframe');
  frame.title = 'Chess Helper floating analysis panel';
  frame.allow = 'clipboard-write';
  frame.addEventListener(
    'load',
    () =>
      frame?.contentWindow?.postMessage(
        { type: 'aca-host-detached', detached: detachedMode },
        lifetime.origin,
      ),
    { signal: lifetime.events.signal },
  );
  frame.src = detachedMode ? `${lifetime.panelUrl}&host-detached=1` : lifetime.panelUrl;
  root.append(overlay, bar, frame);
  document.documentElement.append(host);
}
const onMessage: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (
  message,
  sender,
  respond,
) => {
  if (!lifetime.alive()) return;
  if (sender.id !== lifetime.id) return;
  if (message?.type === 'aca-detached') {
    applyDetached(message.on === true);
    respond({ ok: true, detached: detachedMode, build: installedBuild });
    return;
  }
  if (message?.type === 'aca-launch-panel') {
    if (!loaded || message.build !== installedBuild || Date.now() > message.expires) return;
    if (detachedMode) {
      void lifetime.run(() => chrome.runtime.sendMessage({ type: 'aca-detach-focus' }));
      respond({ visible: true, detached: true, build: installedBuild });
      return;
    }
    if (streamerMode) {
      streamerMode = false;
      void lifetime.run(() => chrome.storage.local.set({ [streamerKey]: false }));
    }
    layout.visible = message.show === true || !layout.visible;
    mount();
    position();
    persistLayout(true);
    respond({ visible: layout.visible, build: installedBuild });
    return;
  }
  if (message?.type === 'aca-context') respond(context());
  if (message?.type === 'aca-overlay') {
    const c = context();
    analysis = c.allowed && message.analysis?.fen === c.fen ? message.analysis : undefined;
    packetAt = Date.now();
    position();
    respond({ ok: true });
  }
};
chrome.runtime.onMessage.addListener(onMessage);
lifetime.track(() => chrome.runtime.onMessage.removeListener(onMessage));
window.addEventListener(
  'message',
  (e) => {
    if (
      e.source !== frame?.contentWindow ||
      e.origin !== lifetime.origin ||
      e.data?.type !== 'aca-panel'
    )
      return;
    const d = e.data;
    if (!frame) return;
    if (Number.isFinite(d.resizeStart?.x) && Number.isFinite(d.resizeStart?.y) && panelRoot) {
      endResize();
      const initial = {
        x: d.resizeStart.x,
        y: d.resizeStart.y,
        width: layout.width,
        height: layout.height,
      };
      resizeShield = document.createElement('div');
      resizeShield.className = 'resize-shield';
      // Keep the gesture in the host document: resizing an iframe can release its pointer capture.
      resizeShield.onpointermove = (event) => {
        layout = sanitizeLayout({
          ...layout,
          width: Math.min(innerWidth - 16, initial.width + event.screenX - initial.x),
          height: Math.min(innerHeight - 16, initial.height + event.screenY - initial.y),
        });
        position();
        persistLayout();
      };
      resizeShield.onpointerup = endResize;
      resizeShield.onpointercancel = endResize;
      panelRoot.append(resizeShield);
    }
    if (Number.isFinite(d.dx) && Number.isFinite(d.dy)) {
      const r = frame.getBoundingClientRect();
      layout = sanitizeLayout({
        ...layout,
        docked: false,
        x: Math.max(8, Math.min(innerWidth - r.width - 8, r.left + d.dx)),
        y: Math.max(8, Math.min(innerHeight - 52, r.top + d.dy)),
      });
    }
    if (Number.isFinite(d.resize?.dx) && Number.isFinite(d.resize?.dy)) {
      layout = sanitizeLayout({
        ...layout,
        width: Math.min(innerWidth - 16, layout.width + d.resize.dx),
        height: Math.min(innerHeight - 16, layout.height + d.resize.dy),
      });
    }
    if (d.layout && typeof d.layout === 'object')
      layout = sanitizeLayout({ ...layout, ...d.layout });
    position();
    persistLayout(!!d.layout || !!d.commit);
  },
  eventOptions,
);
void lifetime
  .run(async () => {
    const stored = await chrome.storage.local.get([
      'preferences',
      'aca-review-recording',
      streamerKey,
      panelKey(location.hostname),
    ]);
    let detached = false;
    try {
      const state = await chrome.runtime.sendMessage({ type: 'aca-detached-status' });
      detached = state?.detached === true;
    } catch {
      // A missing background response means no private panel is attached.
    }
    return { stored, detached };
  })
  .then((result) => {
    if (!result || !lifetime.alive()) return;
    const { stored: r, detached } = result;
    settings = sanitize(r.preferences);
    streamerMode = streamerModeFrom(r[streamerKey]);
    detachedMode = detached;
    gameRecords.recording = r['aca-review-recording'] === true;
    layout = sanitizeLayout(r[panelKey(location.hostname)]);
    loaded = true;
    mount();
    position();
    lifetime.announceToolbarReady();
  });
const onStorage: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
  if (!lifetime.alive()) return;
  if (area === 'local' && changes[streamerKey]) {
    streamerMode = streamerModeFrom(changes[streamerKey].newValue);
    position();
  }
  if (area === 'local' && changes['aca-review-recording'])
    gameRecords.recording = changes['aca-review-recording'].newValue === true;
  if (area === 'local' && changes.preferences) {
    const next = sanitize(changes.preferences.newValue);
    if (next.panelWidth !== settings.panelWidth) {
      layout.width = next.panelWidth;
      persistLayout();
    }
    settings = next;
    position();
  }
};
chrome.storage.onChanged.addListener(onStorage);
lifetime.track(() => chrome.storage.onChanged.removeListener(onStorage));
// Synchronous mutations immediately clear a stale overlay. Polling also catches history API navigation.
let scheduled = false;
let animation = 0;
const observer = new MutationObserver(() => {
  if (scheduled) return;
  scheduled = true;
  animation = requestAnimationFrame(() => {
    scheduled = false;
    mount();
    position();
  });
});
observer.observe(document.documentElement, {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ['class', 'style', 'data-fen', 'data-game-status'],
  characterData: true,
});
lifetime.track(() => observer.disconnect());
lifetime.track(() => cancelAnimationFrame(animation));
lifetime.track(() => clearTimeout(saveTimer));
window.addEventListener('scroll', position, { ...eventOptions, capture: true });
window.addEventListener('resize', position, eventOptions);
window.addEventListener('blur', endResize, eventOptions);
window.addEventListener(
  'pagehide',
  () => {
    persistLayout(true);
    lifetime.dispose();
  },
  eventOptions,
);
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape') endResize();
  },
  eventOptions,
);
document.addEventListener('visibilitychange', position, eventOptions);
const poll = setInterval(() => {
  mount();
  position();
  if (!lastAllowed && overlay) overlay.innerHTML = '';
}, 250);

lifetime.track(() => clearInterval(poll));
