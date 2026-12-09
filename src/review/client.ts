export async function gameRequest<T>(op: string, args: object = {}): Promise<T> {
  const reply = await chrome.runtime.sendMessage({ type: 'aca-game-library', op, args });
  if (!reply?.ok) throw new Error(reply?.error || 'The local game library is unavailable.');
  return reply.value as T;
}
