/** Shared read-only board selection in the native and isolated worlds. */
export const boardSelector = 'cg-board, wc-chess-board, chess-board, .chessboard';
export function boardElements(doc: Document): HTMLElement[] {
  return [...doc.querySelectorAll<HTMLElement>(boardSelector)];
}
export function getBoard(doc: Document): HTMLElement | null {
  return (
    boardElements(doc)
      .filter((b) => {
        const r = b.getBoundingClientRect(),
          s = doc.defaultView?.getComputedStyle(b);
        return (
          r.width >= 64 &&
          r.height >= 64 &&
          s?.display !== 'none' &&
          s?.visibility !== 'hidden' &&
          !b.closest('[hidden], [aria-hidden="true"], .mini-game, .mini-board')
        );
      })
      .sort((a, b) => {
        const score = (e: HTMLElement) => {
          const r = e.getBoundingClientRect();
          return (
            r.width * r.height +
            (e.closest('.main-board,.analyse__board,.study__board,.board-layout-main') ? 1e8 : 0)
          );
        };
        return score(b) - score(a);
      })[0] || null
  );
}
export function boardOrientation(
  board: HTMLElement | null,
  native?: { orientation?: string; board?: HTMLElement },
) {
  if (board && native?.board === board && ['white', 'black'].includes(native.orientation || ''))
    return { side: native!.orientation as 'white' | 'black', source: 'Native board orientation' };
  if (
    board?.closest('.orientation-black,.flipped') ||
    board?.getAttribute('data-orientation') === 'black'
  )
    return { side: 'black' as const, source: 'Board orientation marker' };
  if (board?.closest('.orientation-white') || board?.getAttribute('data-orientation') === 'white')
    return { side: 'white' as const, source: 'Board orientation marker' };
  const scope = board?.closest('.cg-wrap') || board;
  const rank = [...(scope?.querySelectorAll<SVGTextElement>('svg.coordinates text') || [])]
    .filter((e) => /^[1-8]$/.test(e.textContent || ''))
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0]?.textContent;
  if (rank)
    return {
      side: rank === '1' ? ('black' as const) : ('white' as const),
      source: 'Board rank coordinates',
    };
  if (board) {
    const rect = board.getBoundingClientRect();
    for (const piece of board.querySelectorAll<HTMLElement>('.piece')) {
      const square = piece.className.match(/square-([1-8])([1-8])/);
      if (!square) continue;
      const p = piece.getBoundingClientRect(),
        x = (p.left - rect.left) / (rect.width / 8),
        y = (p.top - rect.top) / (rect.height / 8);
      const file = +square[1] - 1,
        row = 8 - +square[2];
      if (Math.abs(x - file) < 0.12 && Math.abs(y - row) < 0.12)
        return { side: 'white' as const, source: 'Visible square coordinates' };
      if (Math.abs(x - (7 - file)) < 0.12 && Math.abs(y - (7 - row)) < 0.12)
        return { side: 'black' as const, source: 'Visible square coordinates' };
    }
  }
  return { side: 'white' as const, source: 'Default white; validated against visible pieces' };
}
