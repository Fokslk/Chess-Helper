export const streamerKey = 'chess-helper-streamer';

export function streamerModeFrom(value: unknown): boolean {
  return value === true;
}

export async function readStreamerMode(): Promise<boolean> {
  return streamerModeFrom((await chrome.storage.local.get(streamerKey))[streamerKey]);
}

export async function writeStreamerMode(on: boolean): Promise<void> {
  await chrome.storage.local.set({ [streamerKey]: on });
}

export async function toggleStreamerMode(): Promise<boolean> {
  const next = !(await readStreamerMode());
  await writeStreamerMode(next);
  return next;
}
