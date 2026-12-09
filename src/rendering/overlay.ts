import type { Analysis, Settings } from '../types';
import { formatScore } from '../analysis/classification';
import { Chess } from 'chess.js';
export function squarePoint(square: string, side: 'white' | 'black'): [number, number] {
  let x = square.charCodeAt(0) - 97,
    y = 8 - Number(square[1]);
  if (side === 'black') {
    x = 7 - x;
    y = 7 - y;
  }
  return [x * 100 + 50, y * 100 + 50];
}
function arrow(
  move: string,
  side: 'white' | 'black',
  width: number,
  color: string,
  opacity: number,
  layer: string,
  offset = 0,
) {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) return '';
  const [x, y] = squarePoint(move.slice(0, 2), side);
  const [toX, toY] = squarePoint(move.slice(2, 4), side);
  const distance = Math.hypot(toX - x, toY - y);
  if (!distance) return '';
  const angle = (Math.atan2(toY - y, toX - x) * 180) / Math.PI;
  const tip = distance - 14;
  const base = tip - Math.max(23, width * 1.65);
  const shaft = width / 2;
  const head = Math.max(11, width * 1.05);
  return `<path data-arrow="${layer}" data-uci="${move}" d="M0 ${-shaft} H${base} V${-head} L${tip} 0 L${base} ${head} V${shaft} H0 A${shaft} ${shaft} 0 0 1 0 ${-shaft} Z" transform="translate(${x} ${y}) rotate(${angle}) translate(0 ${offset})" fill="${color}" opacity="${opacity}"/>`;
}
export function overlaySvg(
  analysis: Analysis | undefined,
  s: Settings,
  side: 'white' | 'black',
  _id: string,
): string {
  if (!analysis || !s.enabled || s.overlayMode === 'hidden') return '';
  const rows = analysis.variations.filter(Boolean).slice(0, s.multiPv);
  const esc = (v: string) => v.replace(/[<>&"']/g, '');
  const arrows = rows
    .map((v, i) => {
      const move = v.moves[0];
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move || '')) return '';
      const [x1, y1] = squarePoint(move.slice(0, 2), side),
        [x2, y2] = squarePoint(move.slice(2, 4), side);
      const color = esc(i === 0 ? s.arrowColor : s.secondaryColor);
      if (s.overlayMode === 'piece')
        return `<circle data-hint="piece" cx="${x1}" cy="${y1}" r="39" fill="${color}" fill-opacity="${s.opacity * 0.2}" stroke="${color}" stroke-width="${s.thickness}" opacity="${s.opacity}"/>`;
      if (s.overlayMode === 'destination')
        return `<rect data-hint="destination" x="${x2 - 46}" y="${y2 - 46}" width="92" height="92" rx="9" fill="${color}" opacity="${s.opacity * 0.5}"/>`;
      const labelY = Math.max(2, Math.min(768, y2 - 34 + i * 22));
      return `${s.highlights ? `<rect x="${x2 - 50}" y="${y2 - 50}" width="100" height="100" fill="${color}" opacity=".22"/>` : ''}${s.arrows ? arrow(move, side, s.thickness * (i ? 0.75 : 1), color, s.opacity * (i ? 0.75 : 1), 'engine') : ''}${s.labels ? `<g><rect x="${x2 - 38}" y="${labelY}" width="76" height="28" rx="8" fill="#18231f"/><text x="${x2}" y="${labelY + 20}" text-anchor="middle" fill="#e9f4ed" font-family="system-ui" font-size="20">${esc(formatScore(v, s.perspective === 'player' && side === 'black' ? -1 : 1))}</text></g>` : ''}`;
    })
    .reverse()
    .join('');
  let threat = '';
  if (s.threats && s.overlayMode !== 'piece') {
    const pv = rows[0]?.moves;
    try {
      const board = new Chess(analysis.fen);
      const play = (uci: string) =>
        board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (pv?.[0] && pv?.[1]) {
        play(pv[0]);
        const reply = play(pv[1]);
        const [x, y] = squarePoint(reply.to, side);
        threat = `<g data-threat="${esc(reply.san)}"><rect x="${x - 43}" y="${y - 43}" width="86" height="86" rx="10" fill="none" stroke="#f4a153" stroke-width="7" stroke-dasharray="12 9" opacity="${s.opacity}"/><title>Opponent reply after best move: ${esc(reply.san)}</title></g>`;
      }
    } catch {
      /* An incomplete PV cannot supply a threat. */
    }
  }
  let badge = '';
  if (s.quality && analysis.annotation && /^[a-h][1-8]$/.test(analysis.annotation.square)) {
    const [x, y] = squarePoint(analysis.annotation.square, side);
    const label = esc(analysis.annotation.label);
    const color =
      label === 'Blunder' || label === 'Mistake'
        ? '#ff6978'
        : label === 'Inaccuracy'
          ? '#ddc680'
          : '#91cba7';
    badge = `<g data-quality="${label}"><rect x="${Math.min(666, Math.max(2, x - 34))}" y="${Math.max(2, y - 48)}" width="132" height="30" rx="8" fill="#18231d"/><text x="${Math.min(732, Math.max(68, x + 32))}" y="${Math.max(23, y - 26)}" fill="${color}" text-anchor="middle" font-size="19" font-family="system-ui">${label}</text></g>`;
  }
  const engineMoves = new Set(s.arrows ? rows.map((v) => v.moves[0]?.slice(0, 4)) : []);
  const human = (analysis.humanMoves || [])
    .slice(0, s.multiPv)
    .map(({ move, probability }, i) => {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) return '';
      const color = '#dfa8fc';
      const [x, y] = squarePoint(move.slice(0, 2), side);
      const [toX, toY] = squarePoint(move.slice(2, 4), side);
      if (s.overlayMode === 'piece')
        return `<circle data-hint="human-piece" cx="${x}" cy="${y}" r="34" fill="none" stroke="${color}" stroke-width="${s.thickness}" opacity="${s.opacity}"/>`;
      if (s.overlayMode === 'destination')
        return `<rect data-hint="human-destination" x="${toX - 40}" y="${toY - 40}" width="80" height="80" rx="10" fill="${color}" opacity="${s.opacity * 0.5}"/>`;
      const mark = s.arrows
        ? arrow(
            move,
            side,
            s.thickness * (i ? 0.65 : 0.9),
            color,
            s.opacity * (i ? 0.65 : 1),
            'human',
            engineMoves.has(move.slice(0, 4)) ? 19 : 0,
          )
        : '';
      return (
        mark +
        (s.labels && Number.isFinite(probability)
          ? `<text data-human-probability="true" x="${toX}" y="${Math.min(785, toY + 23 + i * 16)}" fill="${color}" stroke="#17211b" stroke-width="3" paint-order="stroke" text-anchor="middle" font-size="18">${(probability * 100).toFixed(1)}%</text>`
          : '')
      );
    })
    .join('');
  const books = s.openings && s.overlayMode === 'arrows' ? analysis.openingMoves || [] : [];
  const bookArrows = books
    .slice(0, 2)
    .map((move) =>
      arrow(
        move,
        side,
        7,
        '#be8a52',
        s.opacity,
        'opening',
        engineMoves.has(move.slice(0, 4)) ? -22 : 0,
      ),
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="100%" height="100%" aria-hidden="true" style="overflow:visible;pointer-events:none">${bookArrows}${arrows}${human}${threat}${badge}</svg>`;
}
export function whitePercent(analysis?: Analysis): number {
  const v = analysis?.variations[0];
  if (!v) return 50;
  if (v.mate !== undefined)
    return v.mate > 0 ? 100 : v.mate < 0 ? 0 : analysis?.fen.split(' ')[1] === 'w' ? 0 : 100;
  return Math.max(2, Math.min(98, 50 + 48 * Math.tanh((v.cp || 0) / 400)));
}
