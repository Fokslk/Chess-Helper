import { reviewLibrary as library, type Checkpoint } from './library';
import { recordFromPgn, siteKey } from './record';
import { publicRecord, websiteGame } from './acquisition';
import { Chess } from 'chess.js';
import { positionError } from '../chess/recognition';
import { methodVersion } from './method';
import { openingAt } from '../analysis/openings';

export function registerReviewLibrary() {
  let active: chrome.runtime.Port | undefined;
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'aca-local-review-worker') return;
    if (
      port.sender?.id !== chrome.runtime.id ||
      port.sender.url?.split(/[?#]/, 1)[0] !== chrome.runtime.getURL('index.html')
    ) {
      port.disconnect();
      return;
    }
    port.onMessage.addListener((message) => {
      if (message !== 'acquire') return;
      if (!active) active = port;
      port.postMessage(active === port ? 'ready' : 'busy');
    });
    port.onDisconnect.addListener(() => {
      if (active === port) active = undefined;
    });
  });
  chrome.runtime.onMessage.addListener((m, sender, respond) => {
    if (m?.type !== 'aca-game-library' || sender.id !== chrome.runtime.id || !sender.url) return;
    const url = new URL(sender.url),
      owned =
        url.origin === new URL(chrome.runtime.getURL('/')).origin && url.pathname === '/index.html',
      site = sender.frameId === 0 ? websiteGame(url) : undefined;
    if (!owned && !site) return;
    const args = m.args || {};
    const action = async () => {
      if (m.op === 'add' || m.op === 'fetch-public') {
        const download = m.op === 'fetch-public';
        const target =
          site ||
          (owned && download && typeof args.link === 'string'
            ? websiteGame(new URL(args.link))
            : undefined);
        if (download && !target?.siteId)
          throw new Error('Enter a public Chess.com or Lichess game link.');
        if (site && args.expectedId !== undefined && args.expectedId !== site.siteId)
          throw new Error('The website has navigated to another game.');
        const source = target?.source || args.source || 'import',
          siteId = target ? target.siteId : args.siteId;
        const pgn = download
          ? await publicRecord(target!, args.hint || {}, AbortSignal.timeout(18000))
          : args.pgn;
        if (
          !['practice', 'import', 'chesscom', 'lichess'].includes(source) ||
          typeof pgn !== 'string'
        )
          throw new Error('Invalid game source.');
        let entry = await recordFromPgn(pgn, source, siteId, args.expectedPlies);
        if (args.result && args.result !== entry.result)
          throw new Error('The visible game result disagrees with the record.');
        if (
          !download &&
          site?.source === 'lichess' &&
          site.siteId &&
          !entry.white &&
          !entry.black
        ) {
          try {
            const exported = await publicRecord(site, {}, AbortSignal.timeout(6000));
            const enriched = await recordFromPgn(exported, source, siteId, entry.plies);
            if (enriched.fingerprint === entry.fingerprint) entry = enriched;
          } catch {
            /* Retain the verified native record when the public archive is unavailable. */
          }
        }
        if (!entry.opening) {
          const game = new Chess();
          game.loadPgn(entry.pgn, { strict: true });
          for (const move of game.history({ verbose: true }).slice(0, 60).reverse()) {
            const name = (await openingAt(move.after))?.n;
            if (name) {
              entry.opening = name.join(' · ');
              break;
            }
          }
        }
        const saved = await library.add(entry);
        return owned ? saved : { id: saved.id };
      }
      if (site && siteKey(site.source, site.siteId)) {
        const key = siteKey(site.source, site.siteId)!;
        if (m.op === 'checkpoint') return library.checkpoint(key);
        if (m.op === 'record') {
          const cp: Checkpoint = args.checkpoint;
          if (
            !cp ||
            cp.key !== key ||
            typeof cp.root !== 'string' ||
            positionError(cp.root) ||
            !Array.isArray(cp.sans) ||
            cp.sans.length > 4000
          )
            throw new Error('Invalid checkpoint.');
          const board = new Chess(cp.root);
          for (const san of cp.sans) board.move(san, { strict: true });
          if (board.fen() !== cp.fen)
            throw new Error('The move record disagrees with the observed position.');
          return library.record({ ...cp, time: Date.now() });
        }
      }
      if (!owned) throw new Error('This action requires the extension workspace.');
      switch (m.op) {
        case 'list':
          return library.list();
        case 'options':
          return library.options(args);
        case 'game':
          return library.game(args.id);
        case 'reports':
          return library.reports(args.id);
        case 'save':
          if (args.report?.method !== methodVersion) throw new Error('Unknown review method.');
          return library.save(args.report);
        case 'remove':
          return library.remove(args.id);
        case 'clear':
          return library.clear();
        default:
          throw new Error('Unknown Game Review action.');
      }
    };
    void action()
      .then(async (value) => {
        if (['add', 'fetch-public', 'options', 'remove', 'save', 'clear'].includes(m.op)) {
          const changes: Record<string, unknown> = { 'aca-review-revision': crypto.randomUUID() };
          if (m.op === 'options')
            changes['aca-review-recording'] = (value as { recording: boolean }).recording;
          await chrome.storage.local.set(changes);
        }
        respond({ ok: true, value });
      })
      .catch((error) =>
        respond({
          ok: false,
          error: error instanceof Error ? error.message : 'Local game library unavailable.',
        }),
      );
    return true;
  });
}
