import { useEffect, useState } from 'react';
import {
  PracticeController,
  type PracticeConfig,
  type PracticePlayer,
  type PracticeState,
} from '../training/controller';
import { StockfishEngine } from '../engine/stockfish';
import { effectiveEngine, engineIds, engines } from '../engine/catalog';
import type { EngineCapabilities } from '../engine/provider';
import type { Settings } from '../types';
import { Range } from './components';
import { Strength } from './Strength';
import { practiceDefaults, practicePreferences } from '../training/preferences';
export function Practice({
  controller,
  state,
  fen,
  settings,
}: {
  controller: PracticeController;
  state?: PracticeState;
  fen: string;
  settings: Settings;
}) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<PracticeConfig>(practiceDefaults);
  const [loaded, setLoaded] = useState(false);
  const [ranges, setRanges] = useState<Record<string, EngineCapabilities | undefined>>({}),
    [error, setError] = useState('');  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const saved = globalThis.chrome?.storage
          ? (await chrome.storage.local.get('practice-preferences'))['practice-preferences']
          : JSON.parse(localStorage.getItem('aca-practice') || 'null');
        if (live) setConfig(practicePreferences(saved));
      } catch {
        if (live) setError('Practice preferences could not be loaded.');
      } finally {
        if (live) setLoaded(true);
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const save = async () => {
      try {
        if (globalThis.chrome?.storage)
          await chrome.storage.local.set({ 'practice-preferences': config });
        else localStorage.setItem('aca-practice', JSON.stringify(config));
      } catch {
        setError('Practice preferences could not be saved.');
      }
    };
    void save();
  }, [config, loaded]);
  const white: PracticePlayer =
    config.white === 'human' ? 'human' : effectiveEngine(config.white);
  const black: PracticePlayer =
    config.black === 'human' ? 'human' : effectiveEngine(config.black);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const workers: StockfishEngine[] = [];
    for (const id of new Set([white, black])) {
      if (id === 'human') continue;
      const worker = new StockfishEngine(id, true);
      workers.push(worker);
      void worker
        .init()
        .then(() => {
          if (live) setRanges((r) => ({ ...r, [id]: worker.capabilities }));
          worker.dispose();
        })
        .catch((e) => {
          if (live && e.name !== 'AbortError') setError(e.message);
        });
    }
    return () => {
      live = false;
      workers.forEach((w) => w.dispose());
    };
  }, [white, black, open]);
  const active = state?.state === 'running' || state?.state === 'paused';
  const patch = (v: Partial<PracticeConfig>) => setConfig((c) => ({ ...c, ...v }));
  const players: Record<'white' | 'black', PracticePlayer> = { white, black };
  const strength = (side: 'white' | 'black', player: PracticePlayer) => {
    const inherited =
      player === 'lite'
        ? {
            value: config[`${side}Elo`],
            maximum: config[`${side}Maximum`],
          }
        : { value: (ranges[player]?.elo ?? ranges[player]?.skill)?.default ?? 1600, maximum: true };
    return player === 'human'
      ? inherited
      : (config.providerStrength?.[player]?.[side] ?? inherited);
  };
  const setStrength = (
    side: 'white' | 'black',
    id: Settings['engineId'],
    value: number,
    maximum: boolean,
  ) =>
    setConfig((c) => ({
      ...c,
      providerStrength: {
        ...c.providerStrength,
        [id]: { ...c.providerStrength?.[id], [side]: { value, maximum } },
      },
    }));
  const exportPgn = () => {
    const url = URL.createObjectURL(
      new Blob([state?.pgn || ''], { type: 'application/x-chess-pgn' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chess-helper-practice.pgn';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <details className="practice" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Automatic practice · extension board only</summary>
      <p className="panel-note">
        Human versus engine or engine versus engine. Starts from the current position. No website
        move execution.
      </p>
      <fieldset disabled={active}>
        <div className="practice-players">
          {(['white', 'black'] as const).map((side) => {
            const player = players[side];
            const capability = ranges[player];
            const elo = capability?.limitStrength ? capability.elo : undefined;
            const selected = strength(side, player);
            return (
              <div key={side}>
                <label>
                  {side === 'white' ? 'White' : 'Black'} player
                  <select
                    aria-label={`${side} practice player`}
                    value={player}
                    onChange={(e) => {
                      const id = e.target.value as PracticePlayer;
                      patch({ [side]: id });
                    }}
                  >
                    <option value="human">Human</option>
                    {engineIds.map((id) => (
                      <option value={id} key={id}>
                        {engines[id].name}
                      </option>
                    ))}
                  </select>
                </label>
                {player !== 'human' && (
                  <Strength
                    label={`${side} ${elo ? 'training Elo' : 'skill level'}`}
                    range={elo ?? capability?.skill}
                    ready={!!capability}
                    calibrated={!!elo}
                    value={selected.value}
                    maximum={selected.maximum}
                    onChange={(value) => setStrength(side, player, value, false)}
                    onMaximum={(maximum) => setStrength(side, player, selected.value, maximum)}
                  />
                )}
              </div>
            );
          })}
        </div>
        <Range
          label="Practice search depth"
          min={1}
          max={20}
          value={config.depth}
          onChange={(n) => patch({ depth: n })}
        />
        <Range
          label="Playback delay"
          min={0}
          max={3000}
          step={100}
          unit=" ms"
          value={config.delayMs}
          onChange={(n) => patch({ delayMs: n })}
        />
        <p className="panel-note">
          Style ranks full-strength training candidates. Limited practice plays the engine’s own
          selected move.
        </p>
      </fieldset>
      <div className="panel-actions">
        <button
          className="soft-button"
          disabled={active || !loaded}
          onClick={() => {
            setError('');
            controller.start(
              fen,
              settings,
              {
                ...config,
                white,
                black,
                whiteElo: strength('white', white).value,
                blackElo: strength('black', black).value,
                whiteMaximum: strength('white', white).maximum,
                blackMaximum: strength('black', black).maximum,
              },
            );
          }}
        >
          Start practice
        </button>
        <button
          className="soft-button"
          disabled={state?.state !== 'running'}
          onClick={() => controller.pause()}
        >
          Pause practice
        </button>
        <button
          className="soft-button"
          disabled={state?.state !== 'paused'}
          onClick={() => controller.resume()}
        >
          Resume practice
        </button>
        <button className="soft-button" disabled={!active} onClick={() => controller.step()}>
          Step practice
        </button>
        <button className="soft-button" disabled={!active} onClick={() => controller.stop()}>
          Stop practice
        </button>
        <button className="soft-button" disabled={!state?.moves.length} onClick={exportPgn}>
          Export practice PGN
        </button>
      </div>
      <p role="status" data-testid="practice-status">
        {state?.state || 'idle'}
        {state?.message ? ` · ${state.message}` : ''}
      </p>
      {state?.lastEngineMove && (
        <p className="panel-note">
          Practice move <b>{state.lastEngineMove.san}</b> ·{' '}
          {engines[state.lastEngineMove.provider].name}
          {' · '}
          {state.lastEngineMove.limited ? 'Limited strength' : 'Full-strength search'}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}
