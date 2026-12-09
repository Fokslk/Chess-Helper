import { useEffect, useRef, useState } from 'react';
import {
  analyzeRecord,
  fastDepth,
  reportKey,
  type ReviewEngine,
} from '../analysis/review';
import { gameRequest } from '../review/client';
import { withReviewSlot } from '../review/worker-slot';
import type { GameListing, LibraryOptions } from '../review/library';
import type { GameRecord } from '../review/record';
import type { Report } from '../review/method';
import type { Settings } from '../types';
import { StockfishEngine } from '../engine/stockfish';
import { restoreReview } from '../settings/storage';
import { GameReport } from './GameReport';
import './game-review.css';

export interface ReviewStart {
  id?: string;
  pgn?: string;
  nonce: number;
}
type Listings = { games: GameListing[]; options: LibraryOptions };
export function GameReview({
  settings,
  start,
  message,
  onReport,
}: {
  settings: Settings;
  start?: ReviewStart;
  message?: string;
  onReport?: (record: GameRecord, report: Report) => void;
}) {
  const [list, setList] = useState<Listings>({
    games: [],
    options: { limit: 30, recording: false },
  });
  const [pgn, setPgn] = useState(''),
    [record, setRecord] = useState<GameRecord>(),
    [report, setReport] = useState<Report>();
  const [link, setLink] = useState(''),
    [player, setPlayer] = useState(''),
    [month, setMonth] = useState(''),
    [retrieving, setRetrieving] = useState(false);
  const [running, setRunning] = useState(false),
    [progress, setProgress] = useState(0),
    [status, setStatus] = useState('');
  const [depth] = useState(fastDepth);
  const [confirm, setConfirm] = useState(false);
  const job = useRef<AbortController>(undefined),
    alive = useRef(true),
    generation = useRef(0);
  const selected = useRef<string>(undefined);
  const read = async () => {
    const state = await gameRequest<Listings>('list');
    if (alive.current) setList(state);
  };
  const error = (e: unknown) => {
    if (alive.current)
      setStatus(e instanceof Error ? e.message : 'Game Review could not complete.');
  };
  useEffect(() => {
    alive.current = true;
    void read().catch(error);
    const changed = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && c['aca-review-revision']) void read().catch(error);
    };
    chrome.storage.onChanged.addListener(changed);
    return () => {
      alive.current = false;
      generation.current++;
      job.current?.abort();
      chrome.storage.onChanged.removeListener(changed);
    };
  }, []);
  const show = async (id: string, autoAnalyze = false, again = false) => {
    if (job.current) return;
    const ticket = ++generation.current;
    try {
      const entry = await gameRequest<GameRecord | undefined>('game', { id });
      if (ticket !== generation.current || !alive.current) return;
      if (!entry) throw new Error('This game was removed from the library.');
      if (selected.current !== id) setReport(undefined);
      selected.current = id;
      setRecord(entry);
      setProgress(0);
      setStatus('');
      const reports = await gameRequest<Report[]>('reports', { id });
      if (ticket !== generation.current || !alive.current) return;
      const activeDepth = depth,
        activeEngine: ReviewEngine = 'lite';
      const cached = reports.find((r) => r.key === reportKey(entry, activeEngine, activeDepth));
      const available = cached || reports.sort((a, b) => b.finishedAt - a.finishedAt)[0];
      setReport(available);
      if (available) onReport?.(entry, available);
      if (!autoAnalyze || (cached && !again)) {
        if (cached && autoAnalyze) setStatus('Opened the saved local review.');
        return;
      }
      const ctl = new AbortController();
      job.current = ctl;
      setRunning(true);
      try {
        await withReviewSlot(ctl, async () => {
          const worker = new StockfishEngine(activeEngine);
          const dispose = () => worker.dispose();
          ctl.signal.addEventListener('abort', dispose, { once: true });
          try {
            const result = await analyzeRecord(
              worker,
              entry,
              settings,
              activeDepth,
              ctl.signal,
              (n) => {
                if (alive.current) setProgress(n);
              },
            );
            ctl.signal.throwIfAborted();
            await gameRequest('save', { report: result });
            if (alive.current && ticket === generation.current) {
              setReport(result);
              onReport?.(entry, result);
              setStatus('Review saved on this device.');
            }
          } finally {
            ctl.signal.removeEventListener('abort', dispose);
            dispose();
          }
        });
      } catch (e) {
        if (ctl.signal.aborted) {
          if (alive.current)
            setStatus(
              ctl.signal.reason?.name === 'AbortError'
                ? 'Review canceled.'
                : String(ctl.signal.reason?.message || 'Review interrupted.'),
            );
        } else throw e;
      } finally {
        if (job.current === ctl) job.current = undefined;
        if (alive.current) setRunning(false);
      }
    } catch (e) {
      error(e);
    }
  };
  const load = async (text: string, run = false) => {
    try {
      const entry = await gameRequest<GameRecord>('add', { pgn: text, source: 'import' });
      if (alive.current) await show(entry.id, run);
    } catch (e) {
      error(e);
    }
  };
  useEffect(() => {
    if (start?.id) void show(start.id, true);
    else if (start?.pgn) void load(start.pgn, true);
  }, [start?.nonce]);
  const changeOptions = (options: Partial<LibraryOptions>) => {
    setList((current) => ({ ...current, options: { ...current.options, ...options } }));
    void gameRequest('options', options)
      .then(read)
      .catch((ex) => {
        error(ex);
        void read().catch(error);
      });
  };
  const remove = async (id?: string) => {
    try {
      await gameRequest(id ? 'remove' : 'clear', id ? { id } : {});
      if (!id || id === selected.current) {
        generation.current++;
        selected.current = undefined;
        setRecord(undefined);
        setReport(undefined);
      }
      setConfirm(false);
      await read();
    } catch (e) {
      error(e);
    }
  };
  return (
    <section className="game-review completed-review" aria-label="Completed-game review">
      <header className="panel-heading">
        <h3>Game Review</h3>
        <small>Local Stockfish</small>
      </header>
      {message && !record && <p>{message}</p>}
      <details>
        <summary>Retrieve a public game</summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setRetrieving(true);
            setStatus('Retrieving the public game record…');
            try {
              const entry = await gameRequest<GameRecord>('fetch-public', {
                link,
                hint: { username: player, month },
              });
              await show(entry.id, true);
            } catch (ex) {
              error(ex);
            } finally {
              if (alive.current) setRetrieving(false);
            }
          }}
        >
          <label>
            Public game link{' '}
            <input required type="url" value={link} onChange={(e) => setLink(e.target.value)} />
          </label>
          {/^(?:https:\/\/)(?:www\.)?chess\.com\//i.test(link) && (
            <>
              <label>
                Chess.com player{' '}
                <input required value={player} onChange={(e) => setPlayer(e.target.value)} />
              </label>
              <label>
                Game month{' '}
                <input
                  required
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                />
              </label>
            </>
          )}
          <button disabled={running || retrieving}>
            {retrieving ? 'Retrieving…' : 'Retrieve and review'}
          </button>
        </form>
      </details>
      <details open>
        <summary>Import PGN</summary>
        <textarea
          aria-label="Completed PGN"
          value={pgn}
          onChange={(e) => setPgn(e.target.value)}
          placeholder="Paste one completed game"
          disabled={running}
        />
        <div className="review-actions">
          <button disabled={!pgn.trim() || running} onClick={() => void load(pgn)}>
            Load PGN
          </button>
          <label>
            PGN file{' '}
            <input
              aria-label="Import PGN file"
              type="file"
              accept=".pgn,text/plain,application/x-chess-pgn"
              disabled={running}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (file.size > 500000) {
                  setStatus('Choose a PGN under 500 KB.');
                  return;
                }
                try {
                  await load(await file.text());
                } catch (ex) {
                  error(ex);
                }
              }}
            />
          </label>
        </div>
      </details>
      <details open={!record && list.games.length > 0}>
        <summary>Recent games ({list.games.length})</summary>
        <ul className="recent-games">
          {list.games.map((g) => (
            <li key={g.id}>
              <strong>
                {g.white || 'White'} – {g.black || 'Black'}
              </strong>
              <small>
                {g.opening || 'Opening unidentified'} · {g.date || 'Game date unavailable'} ·{' '}
                {g.result} · {g.moveCount} moves ({g.plies} plies) ·{' '}
                {g.reviewed ? 'Reviewed' : 'Ready to review'}
              </small>
              <div className="review-actions">
                <button disabled={running} onClick={() => void show(g.id, !g.reviewed)}>
                  {g.reviewed ? 'Open review' : 'Review game'}
                </button>
                {g.reviewed && (
                  <button disabled={running} onClick={() => void show(g.id, true, true)}>
                    Analyze again
                  </button>
                )}
                <button disabled={running} onClick={() => void remove(g.id)}>
                  Delete game
                </button>
              </div>
            </li>
          ))}
        </ul>
        <label>
          Keep recent games{' '}
          <select
            value={list.options.limit}
            onChange={(e) => changeOptions({ limit: Number(e.target.value) })}
          >
            {[10, 30, 60, 100].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={list.options.recording}
            onChange={(e) => changeOptions({ recording: e.target.checked })}
          />{' '}
          Record moves locally when an archive is unavailable
        </label>
        <button disabled={running || !list.games.length} onClick={() => setConfirm(true)}>
          Clear history
        </button>
        {confirm && (
          <span>
            {' '}
            Remove all saved games and reports?{' '}
            <button onClick={() => void remove()}>Remove all</button>
            <button onClick={() => setConfirm(false)}>Keep games</button>
          </span>
        )}
      </details>
      {record && (
        <>
          <strong>
            {record.white || 'White'} – {record.black || 'Black'} · {record.result}
          </strong>
          <small>{record.plies} plies</small>
        </>
      )}
      <div className="review-actions">
        <label>
          Review profile{' '}
          <select aria-label="Review profile" value={depth} disabled>
            <option value={fastDepth}>Fast · depth {fastDepth}</option>
          </select>
        </label>
        {running ? (
          <button onClick={() => job.current?.abort()}>Stop review</button>
        ) : (
          <button
            className="primary"
            disabled={!record}
            onClick={() => record && void show(record.id, true, !!report)}
          >
            {report ? 'Analyze again' : 'Review game'}
          </button>
        )}
      </div>
      {running && (
        <div role="status">
          Reviewing {progress} / {record?.plies} plies{' '}
          <progress max={record?.plies} value={progress} />
        </div>
      )}
      {status && <p role="status">{status}</p>}
      {record && report && (
        <GameReport
          key={report.key}
          record={record}
          report={report}
          settings={settings}
        />
      )}
      {!record && !list.games.length && (
        <button
          className="text-button"
          onClick={() =>
            void restoreReview()
              .then((old) => (old ? load(old.pgn) : setStatus('No previous review found.')))
              .catch(error)
          }
        >
          Recover a review saved in 0.3.2
        </button>
      )}
    </section>
  );
}
