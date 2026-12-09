export async function withReviewSlot<T>(controller: AbortController, run: () => Promise<T>) {
  controller.signal.throwIfAborted();
  const port = chrome.runtime.connect({ name: 'aca-local-review-worker' });
  const disconnected = () => {
    void chrome.runtime.lastError;
    controller.abort(new Error('The review connection ended. Retry this review.'));
  };
  port.onDisconnect.addListener(disconnected);
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      const aborted = () => {
        cleanup();
        reject(controller.signal.reason);
      };
      const received = (answer: unknown) => {
        cleanup();
        if (answer === 'ready') resolve();
        else reject(new Error('Another local review is running. Finish or cancel it first.'));
      };
      const cleanup = () => {
        port.onMessage.removeListener(received);
        controller.signal.removeEventListener('abort', aborted);
      };
      controller.signal.addEventListener('abort', aborted, { once: true });
      port.onMessage.addListener(received);
      port.postMessage('acquire');
    });
    heartbeat = setInterval(() => port.postMessage('working'), 15000);
    return await run();
  } finally {
    clearInterval(heartbeat);
    port.onDisconnect.removeListener(disconnected);
    port.disconnect();
  }
}
