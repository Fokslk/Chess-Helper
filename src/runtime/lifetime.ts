const manifest = globalThis.chrome?.runtime?.getManifest?.();
export const installedBuild = manifest?.version_name || manifest?.version || 'Development preview';

/** One content-script lifetime. Cached URLs remain safe after Chrome invalidates its APIs. */
export class RuntimeLifetime {
  readonly events = new AbortController();
  readonly id = chrome.runtime.id;
  readonly origin = chrome.runtime.getURL('').replace(/\/$/, '');
  readonly panelUrl = chrome.runtime.getURL('index.html?embedded=1');
  private cleanups: (() => void)[] = [];
  private port?: chrome.runtime.Port;
  disposed = false;
  private onDispose: (reason: string) => void;
  constructor(onDispose: (reason: string) => void) {
    this.onDispose = onDispose;
    try {
      this.port = chrome.runtime.connect({ name: 'aca-lifetime' });
      this.port.onDisconnect.addListener(() => {
        // Read lastError to prevent Chrome's unchecked-port warning.
        void chrome.runtime.lastError;
        this.dispose(
          'Extension connection ended. Your game was preserved. Refresh this page when ready to reconnect.',
        );
      });
    } catch {
      queueMicrotask(() =>
        this.dispose(
          'Extension connection unavailable. Refresh this page when ready to reconnect.',
        ),
      );
    }
  }
  track(cleanup: () => void) {
    this.cleanups.push(cleanup);
  }
  announceToolbarReady() {
    if (!this.alive()) return;
    try {
      this.port?.postMessage({ type: 'aca-toolbar-ready', build: installedBuild });
    } catch {
      // A racing disconnect is handled by the lifetime port.
    }
  }
  alive(): boolean {
    if (this.disposed) return false;
    try {
      if (chrome.runtime.id === this.id) return true;
    } catch {
      /* invalidated */
    }
    this.dispose(
      'Extension updated. Your game was preserved. Refresh this page when ready to reconnect.',
    );
    return false;
  }
  async run<T>(action: () => Promise<T>): Promise<T | undefined> {
    if (!this.alive()) return;
    try {
      return await action();
    } catch (error) {
      if (!this.alive()) return;
      this.dispose(`Extension connection failed: ${String(error)}. Refresh this page when ready.`);
    }
  }
  dispose(reason = '') {
    if (this.disposed) return;
    this.disposed = true;
    this.events.abort();
    for (const cleanup of this.cleanups.splice(0)) {
      try {
        cleanup();
      } catch {
        /* detached API */
      }
    }
    try {
      this.port?.disconnect();
    } catch {
      /* already disconnected */
    }
    this.onDispose(reason);
  }
}
