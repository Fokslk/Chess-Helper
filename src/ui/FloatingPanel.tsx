import { PrivacyLink } from './PrivacyLink';
import { DiscordLink } from './DiscordLink';
import type { usePrediction } from '../training/use-prediction';
import { Intelligence } from './Intelligence';
import { Evaluation } from './Evaluation';
import { EnginePicker } from './EnginePicker';
import { AssetManager } from './AssetManager';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { defaultLayout, panelTabs } from '../panel/layout';
import { defaults, clearGames } from '../settings/storage';
import type { Analysis, PageContext, PanelLayout, PanelSection, Settings } from '../types';
import { Icon, Mark, Range, Toggle } from './components';
import { Variations } from './Variations';
import { GameReview, type ReviewStart } from './CompletedReview';
import { Diagnostics } from './Diagnostics';
import { CopyText } from './CopyText';
import { ShortcutSettings } from './ShortcutSettings';
import { FirstUseGuide } from './FirstUseGuide';
import { StudyLibrary, useStudyLibrary } from './StudyLibrary';
import { shortcutAction } from '../settings/shortcuts';
import { streamerKey } from '../settings/streamer';
import { profiles } from '../engine/performance';
import type { EngineDiagnostics } from '../types';
import { installedBuild } from '../runtime/lifetime';
import { ModeSelectors, PlaystyleControl, StudySwitch } from './StudyControls';
import { StudyExtras, type useStudyExtras } from './StudyExtras';
import { playstylePick } from '../training/playstyles';
import { sanLine } from '../chess/game';
import './floating.css';

interface Props {
  context: PageContext;
  settings: Settings;
  streamer: boolean;
  analysis?: Analysis;
  study: ReturnType<typeof useStudyExtras>;
  searchDepth: number;
  human: ReturnType<typeof usePrediction>;
  hasHumanHistory: boolean;
  clearAnalysis: () => void;
  backgroundSuspended: boolean;
  engineState: ReactNode;
  engineDiagnostics: EngineDiagnostics;
  onRetry: () => void;
  error: string;
  onSettings: (settings: Settings) => void;
  onWorkspace: (fen?: string) => void;
  detached?: boolean;
}
const post = (data: object) => parent.postMessage({ type: 'aca-panel', ...data }, '*');
export function FloatingPanel({
  context,
  settings,
  streamer,
  analysis,
  study,
  searchDepth,
  human,
  hasHumanHistory,
  clearAnalysis,
  backgroundSuspended,
  engineState,
  engineDiagnostics,
  onRetry,
  error,
  onSettings,
  onWorkspace,
  detached = false,
}: Props) {
  const [layout, setLayout] = useState<PanelLayout>(() =>
    detached
      ? {
          ...(context.panel || defaultLayout),
          x: null,
          y: 0,
          visible: true,
          collapsed: false,
          docked: false,
          expanded: true,
        }
      : context.panel || defaultLayout,
  );
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewStart, setReviewStart] = useState<ReviewStart>();
  const openReview = (id?: string) => {
    setReviewStart(id ? { id, nonce: Date.now() } : undefined);
    setReviewOpen(true);
    changeLayout({ section: 'Engine' });
  };
  const library = useStudyLibrary(context.allowed ? context.fen : undefined);
  const matches = (keywords: string) =>
    search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((term) => keywords.includes(term));
  const gesture = useRef<{ x: number; y: number; resize: boolean }>(undefined);
  useEffect(() => {
    if (!detached && context.panel) setLayout(context.panel);
  }, [context.panel, detached]);
  useEffect(() => {
    document.documentElement.classList.add('panel-document');
    return () => document.documentElement.classList.remove('panel-document');
  }, []);
  const changeLayout = (change: Partial<PanelLayout>) => {
    setLayout((l) => ({ ...l, ...change }));
    if (!detached) post({ layout: change });
  };
  const closeDetached = () => {
    void chrome.runtime
      .sendMessage({ type: 'aca-detach-close' })
      .then((result) => {
        if (!result?.ok) window.close();
      })
      .catch(() => window.close());
  };
  const toggleDetach = () => {
    if (detached) {
      closeDetached();
      return;
    }
    setNotice('');
    void chrome.runtime
      .sendMessage({ type: 'aca-detach-open' })
      .then((result) => {
        if (!result?.ok)
          setNotice(result?.reason || 'The private panel could not be opened. Try again.');
      })
      .catch(() => setNotice('The private panel could not be opened. Try again.'));
  };
  const patch = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    onSettings({ ...settings, [key]: value });
  const section = (name: PanelSection) => changeLayout({ section: name });
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const action = shortcutAction(event, settings.shortcuts);
      if (!action) return;
      event.preventDefault();
      if (action === 'collapse') changeLayout({ collapsed: !layout.collapsed });
      else if (action === 'analysis' && context.allowed) patch('enabled', !settings.enabled);
      else if (action === 'arrows') patch('arrows', !settings.arrows);
      else if (action === 'lines') patch('showPv', !settings.showPv);
      else if (action === 'evaluation') patch('evaluationBar', !settings.evaluationBar);
      else if (action === 'settings') changeLayout({ section: 'Settings', collapsed: false });
      else if (action === 'mode') {
        const modes: Settings['analysisMode'][] = ['engine', 'human', 'style'];
        patch('analysisMode', modes[(modes.indexOf(settings.analysisMode) + 1) % modes.length]);
        changeLayout({ section: 'Engine', collapsed: false });
      } else if (action === 'previous' || action === 'next') {
        const moves = [...document.querySelectorAll<HTMLButtonElement>('.pv-move')];
        const current = moves.indexOf(document.activeElement as HTMLButtonElement);
        moves[
          Math.max(0, Math.min(moves.length - 1, current + (action === 'previous' ? -1 : 1)))
        ]?.focus();
      }
    };
    document.addEventListener('keydown', handle);
    return () => document.removeEventListener('keydown', handle);
  });
  const start = (e: React.PointerEvent<HTMLElement>, resize = false) => {
    if (detached) return;
    if (resize) {
      e.preventDefault();
      post({ resizeStart: { x: e.screenX, y: e.screenY } });
      return;
    }
    if (!resize && (e.target as HTMLElement).closest('button')) return;
    gesture.current = { x: e.screenX, y: e.screenY, resize };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<HTMLElement>) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.screenX - g.x,
      dy = e.screenY - g.y;
    gesture.current = { ...g, x: e.screenX, y: e.screenY };
    post(g.resize ? { resize: { dx, dy } } : { dx, dy });
  };
  const end = (e: React.PointerEvent<HTMLElement>) => {
    if (detached) return;
    gesture.current = undefined;
    post({ commit: true });
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const reason = context.reason;
  const toolbar = (
    <footer className="float-tools study-toolbar">
      <DiscordLink />
      {layout.section !== 'Engine' && (
        <button
          className={settings.arrows ? 'active' : ''}
          onClick={() => patch('arrows', !settings.arrows)}
          title="Show or hide arrows"
        >
          <Icon name="arrow" size={14} /> Arrows
        </button>
      )}
      <button
        className={settings.evaluationBar ? 'active' : ''}
        onClick={() => {
          patch('evaluationBar', !settings.evaluationBar);
        }}
        title="Show or hide evaluation bar"
      >
        <Icon name="analysis" size={14} /> Eval
      </button>
      <button
        className={settings.labels ? 'active' : ''}
        onClick={() => {
          patch('labels', !settings.labels);
        }}
        title="Show numerical labels"
      >
        Labels
      </button>
      <button
        title="Switch panel mode"
        onClick={() => changeLayout({ expanded: !layout.expanded })}
      >
        <Icon name="expand" size={14} /> {layout.expanded ? 'Compact' : 'Expand'}
      </button>
    </footer>
  );
  const top = analysis?.variations[0];
  const objectiveMove =
    top?.moves[0] && analysis ? sanLine(analysis.fen, [top.moves[0]])[0] : undefined;
  const stylePick =
    settings.analysisMode === 'style' && context.allowed
      ? playstylePick(analysis, settings.playstyle)
      : undefined;
  const quick = (
    <div className="quick-controls">
      <label>
        Lines
        <select
          aria-label="Quick MultiPV"
          value={settings.multiPv}
          onChange={(e) => patch('multiPv', Number(e.target.value))}
        >
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <button
        className="soft-button"
        onClick={() => patch('enabled', !settings.enabled)}
        disabled={!context.allowed}
        title={context.allowed ? 'Enable or pause local analysis' : context.reason}
      >
        <Icon name={settings.enabled && context.allowed ? 'pause' : 'play'} size={14} />
        {settings.enabled && context.allowed ? 'Pause' : 'Analyze'}
      </button>
    </div>
  );
  const arrowRanges = (
    <>
      <Range
        label="Arrow opacity"
        value={Math.round(settings.opacity * 100)}
        min={10}
        max={100}
        unit="%"
        onChange={(v) => patch('opacity', v / 100)}
      />
      <Range
        label="Arrow thickness"
        value={settings.thickness}
        min={4}
        max={28}
        onChange={(v) => patch('thickness', v)}
      />
    </>
  );
  return (
    <div
      style={
        {
          '--panel-scale': layout.scale / 100,
          '--panel-frame-width': context.panelViewport
            ? context.panelViewport.width + 'px'
            : undefined,
          '--panel-frame-height': context.panelViewport
            ? context.panelViewport.height + 'px'
            : undefined,
        } as React.CSSProperties
      }
      className={`floating-panel integrated-panel ${layout.expanded ? 'expanded' : ''} ${layout.collapsed ? 'collapsed' : ''} ${detached ? 'detached-panel' : ''}`}
    >
      <header
        className="float-header"
        onPointerDown={(e) => start(e)}
        onPointerMove={move}
        onPointerUp={end}
        onLostPointerCapture={() => {
          gesture.current = undefined;
        }}
      >
        <Icon name="grip" size={12} />
        <Mark small />
        <b>Chess Helper</b>
        {detached && <span className="detached-chip">PRIVATE</span>}
        {!detached && (
          <button
            className={`icon-button ${layout.docked ? 'selected-button' : ''}`}
            aria-label={layout.docked ? 'Undock panel' : 'Dock panel'}
            title={layout.docked ? 'Return to floating mode' : 'Dock alongside the board'}
            onClick={() => changeLayout({ docked: !layout.docked })}
          >
            <Icon name="overview" size={13} />
          </button>
        )}
        <button
          className="icon-button"
          aria-label={layout.collapsed ? 'Expand panel' : 'Collapse panel'}
          title={layout.collapsed ? 'Expand panel' : 'Collapse panel'}
          onClick={() => changeLayout({ collapsed: !layout.collapsed })}
        >
          {layout.collapsed ? '+' : '−'}
        </button>
        {!detached && (
          <button
            className={`icon-button ${streamer ? 'selected-button' : ''}`}
            aria-label={streamer ? 'Disable streamer mode' : 'Enable streamer mode'}
            title={
              streamer
                ? 'Show hints again (Ctrl+Shift+H)'
                : 'Hide hints and panel for screen sharing (Ctrl+Shift+H)'
            }
            onClick={() => void chrome.storage.local.set({ [streamerKey]: !streamer })}
          >
            <Icon name={streamer ? 'streamerOff' : 'streamer'} size={14} />
          </button>
        )}
        <button
          className={`icon-button ${detached ? 'selected-button' : ''}`}
          aria-label={detached ? 'Attach panel to the game tab' : 'Detach panel to a separate window'}
          title={
            detached
              ? 'Close this window and return the panel to the game tab'
              : 'Open analysis in a separate window; keep it out of a game-window stream'
          }
          onClick={toggleDetach}
        >
          <Icon name={detached ? 'attach' : 'detach'} size={14} />
        </button>
        <button
          className="icon-button"
          aria-label="Panel settings"
          title="Settings in this panel"
          onClick={() => changeLayout({ section: 'Settings', collapsed: false })}
        >
          <Icon name="settings" size={14} />
        </button>
        <button
          className="icon-button"
          aria-label={detached ? 'Close private panel' : 'Hide panel'}
          title={
            detached
              ? 'Close this window and return the panel to the game tab'
              : 'Hide; use the extension icon to show again'
          }
          onClick={() => (detached ? closeDetached() : changeLayout({ visible: false }))}
        >
          <Icon name="close" size={13} />
        </button>
      </header>
      {!layout.collapsed && (
        <>
          {layout.section === 'Engine' && (
            <ModeSelectors
              value={settings.analysisMode}
              reviewOpen={reviewOpen}
              onReview={() => openReview()}
              onChange={(mode) => {
                setReviewOpen(false);
                patch('analysisMode', mode);
              }}
            />
          )}
          <div
            className="float-context"
            data-testid="context-status"
            data-allowed={context.allowed}
            data-context-kind={context.diagnostics?.contextKind}
            data-board-state={context.diagnostics?.boardState}
            data-position-state={context.diagnostics?.positionState}
            data-availability={context.diagnostics?.availability}
            title={context.reason}
          >
            <Icon name="shield" size={12} />
            <span>{reason}</span>
            <span
              className="context-local"
              title={
                detached
                  ? 'Separate window. Share only the game window or tab, not the entire screen.'
                  : undefined
              }
            >
              {detached ? 'PRIVATE' : 'LOCAL'}
            </span>
          </div>
          {detached && (
            <p className="detached-note">
              Share only the game window or tab. This private panel is a separate window.
            </p>
          )}
          <nav className="panel-tabs" role="tablist" aria-label="Panel sections">
            {panelTabs.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-label={tab.label}
                aria-selected={layout.section === tab.id}
                className={layout.section === tab.id ? 'active' : ''}
                title={tab.hint}
                onClick={() => section(tab.id)}
              >
                <Icon name={tab.icon} size={13} />
                {tab.label}
              </button>
            ))}
          </nav>
          <div className="float-body" role="tabpanel" aria-label={`${layout.section} section`}>
                {layout.section === 'Engine' && !reviewOpen && <FirstUseGuide />}
                {layout.section === 'Engine' && !reviewOpen && context.reviewGame?.id && (
                  <button
                    className="primary review-ready"
                    onClick={() => openReview(context.reviewGame?.id)}
                  >
                    <Icon name="review" size={18} /> Review game
                  </button>
                )}
                {layout.section === 'Engine' && reviewOpen && (
                  <GameReview
                    settings={settings}
                    start={reviewStart}
                    message={context.reviewGame?.message}
                  />
                )}
                {layout.section === 'Engine' && !reviewOpen && (
                  <>
                    <div className="study-quick">
                      <StudySwitch
                        label="Threats"
                        icon="threat"
                        title="Show the opponent reply from the best line"
                        value={settings.threats}
                        onChange={() => patch('threats', !settings.threats)}
                      />
                      <StudySwitch
                        label="Openings"
                        icon="book"
                        title="Look up the position in the local opening book"
                        value={settings.openings}
                        onChange={() => patch('openings', !settings.openings)}
                      />
                    </div>
                    <div className="study-quick">
                      <StudySwitch
                        label="Arrows"
                        icon="arrow"
                        title="Show engine move arrows"
                        value={settings.arrows}
                        onChange={() => patch('arrows', !settings.arrows)}
                      />
                      <StudySwitch
                        label="Lines"
                        icon="lines"
                        title="Show variations without changing the search"
                        value={settings.showPv}
                        onChange={() => patch('showPv', !settings.showPv)}
                      />
                    </div>
                    {(settings.analysisMode !== 'human' || settings.humanComparison) && (
                      <EnginePicker settings={settings} onChange={onSettings} />
                    )}
                    {settings.analysisMode === 'style' && (
                      <PlaystyleControl
                        value={settings.playstyle}
                        onChange={(value) => patch('playstyle', value)}
                      />
                    )}
                    <Intelligence
                      fen={context.fen}
                      settings={settings}
                      onSettings={onSettings}
                      prediction={human}
                      hasHistory={hasHumanHistory}
                      hideSelector
                    />
                    {quick}
                    {(settings.analysisMode !== 'human' || settings.humanComparison) && (
                      <div className="float-score">
                        <div className="recommended-move">
                          <small>
                            {settings.analysisMode === 'engine'
                              ? 'Best move'
                              : 'Objective best move'}
                          </small>
                          <strong>{objectiveMove || '—'}</strong>
                        </div>
                        <Evaluation value={top} settings={settings} side={context.orientation} />
                        {engineState}
                        <small>
                          {context.orientation === 'white'
                            ? 'White orientation'
                            : 'Black orientation'}
                        </small>
                      </div>
                    )}
                    {stylePick && (
                      <p className="panel-note">
                        <b>{settings.playstyle}</b> · {stylePick.san} ·{' '}
                        <Evaluation
                          value={stylePick.row}
                          settings={settings}
                          side={context.orientation}
                        />
                      </p>
                    )}
                    {!settings.enabled && (
                      <p className="panel-note">Paused by you. Press Analyze to resume.</p>
                    )}
                    <div className="panel-metrics">
                      <span>
                        Depth <b>{analysis?.variations[0]?.depth ?? '—'}</b>
                      </span>
                      <span>
                        Max <b>{searchDepth || 'Unlimited'}</b>
                      </span>
                      <span>
                        <b>
                          {analysis?.variations[0]
                            ? Math.round(analysis.variations[0].nps).toLocaleString()
                            : '—'}
                        </b>{' '}
                        nodes/s
                      </span>
                    </div>
                    {toolbar}
                    <StudyExtras
                      fen={context.allowed ? context.fen : undefined}
                      settings={settings}
                      study={study}
                    />
                    {context.allowed ? (
                      (settings.analysisMode !== 'human' || settings.humanComparison) && (
                        <Variations
                          analysis={analysis}
                          settings={settings}
                          side={context.orientation}
                          compact
                        />
                      )
                    ) : (
                      <p className="panel-note">{context.reason}</p>
                    )}
                    {engineDiagnostics.search === 'error' && (
                      <button className="soft-button" disabled={!context.allowed} onClick={onRetry}>
                        Retry engine
                      </button>
                    )}
                    {(settings.diagnostics ||
                      !context.allowed ||
                      engineDiagnostics.search === 'error') && (
                      <Diagnostics
                        context={context}
                        engine={engineDiagnostics}
                        error={error}
                        engineId={settings.engineId}
                      />
                    )}
                  </>
                )}
                {layout.section === 'Overlay' && (
                  <>
                    <label className="setting-row">
                      <strong>Hint mode</strong>
                      <select
                        aria-label="Overlay mode"
                        value={settings.overlayMode}
                        onChange={(e) =>
                          patch('overlayMode', e.target.value as Settings['overlayMode'])
                        }
                      >
                        <option value="arrows">Full arrows</option>
                        <option value="piece">Piece only</option>
                        <option value="destination">Destination only</option>
                        <option value="hidden">Hidden</option>
                      </select>
                    </label>
                    <Toggle
                      label="Opponent threats in best continuation"
                      value={settings.threats}
                      onChange={(v) => patch('threats', v)}
                    />
                    <Toggle
                      label="Recommended move arrows"
                      value={settings.arrows}
                      onChange={(v) => patch('arrows', v)}
                    />
                    {arrowRanges}
                    <Toggle
                      label="Evaluation bar"
                      value={settings.evaluationBar}
                      onChange={(v) => patch('evaluationBar', v)}
                    />
                    <Toggle
                      label="Numerical evaluation labels"
                      value={settings.labels}
                      onChange={(v) => patch('labels', v)}
                    />
                    <Toggle
                      label="Destination square highlights"
                      value={settings.highlights}
                      onChange={(v) => patch('highlights', v)}
                    />
                    <Toggle
                      label="Principal variation display"
                      value={settings.showPv}
                      onChange={(v) => patch('showPv', v)}
                    />
                    <Toggle
                      label="Move-quality indicators"
                      value={settings.quality}
                      onChange={(v) => patch('quality', v)}
                    />
                    <p className="panel-note">
                      Changes apply to the original website board when its context is verified.
                    </p>
                  </>
                )}
                {layout.section === 'Settings' && (
                  <>
                    <label className="setting-row">
                      <strong>Find settings</strong>
                      <input
                        type="search"
                        aria-label="Find settings"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                    </label>
                    {matches('keyboard shortcuts key binding') && (
                      <ShortcutSettings
                        bindings={settings.shortcuts}
                        onChange={(bindings) => patch('shortcuts', bindings)}
                      />
                    )}
                    {matches('performance profile balanced battery saver engine worker') && (
                      <label className="setting-row">
                        <strong>Performance profile</strong>
                        <select
                          aria-label="Performance profile"
                          value={settings.performanceProfile}
                          onChange={(event) =>
                            patch(
                              'performanceProfile',
                              event.target.value as Settings['performanceProfile'],
                            )
                          }
                        >
                          {Object.entries(profiles).map(([id, profile]) => (
                            <option key={id} value={id}>
                              {profile.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {matches(
                      'engine evaluation depth hash memory threads multipv diagnostics review model assets',
                    ) && (
                        <>
                          <AssetManager clearAnalysis={clearAnalysis} />
                          <label className="setting-row">
                            <strong>Evaluation perspective</strong>
                            <select
                              aria-label="Evaluation perspective"
                              value={settings.perspective}
                              onChange={(e) =>
                                patch('perspective', e.target.value as Settings['perspective'])
                              }
                            >
                              <option value="white">White</option>
                              <option value="player">Board player</option>
                            </select>
                          </label>

                          <Range
                            label="Maximum depth"
                            value={settings.depth}
                            min={0}
                            max={60}
                            unit={settings.depth === 0 ? ' (unlimited)' : ''}
                            onChange={(v) => patch('depth', v)}
                          />
                          <p className="panel-note">
                            0 means unlimited analysis. Pause or change position to stop a search.
                          </p>
                          <details className="advanced-engine">
                            <summary>Advanced engine settings</summary>
                            <Range
                              label="MultiPV"
                              value={settings.multiPv}
                              min={1}
                              max={6}
                              onChange={(v) => patch('multiPv', v)}
                            />
                            <Range
                              label="Hash memory"
                              value={settings.hashMb}
                              min={16}
                              max={256}
                              step={16}
                              unit=" MB"
                              onChange={(v) => patch('hashMb', v)}
                            />
                            <label className="setting-row">
                              <strong>Threads</strong>
                              <select
                                aria-label="Engine threads"
                                value={Math.min(settings.threads, engineDiagnostics.maxThreads)}
                                disabled={engineDiagnostics.maxThreads === 1}
                                onChange={(e) => patch('threads', Number(e.target.value))}
                              >
                                {Array.from({ length: engineDiagnostics.maxThreads }, (_, i) => (
                                  <option key={i} value={i + 1}>
                                    {i + 1}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <p className="panel-note">
                              Thread controls follow the selected engine’s discovered capabilities.
                            </p>
                          </details>
                          <Toggle
                            label="Show diagnostics"
                            value={settings.diagnostics}
                            onChange={(v) => patch('diagnostics', v)}
                          />
                          <button className="soft-button" onClick={() => openReview()}>
                            Open Game Review
                          </button>
                        </>
                      )}
                    {matches(
                      'theme density dock layout snap size width height scale reset appearance',
                    ) && (
                      <>
                        <label className="setting-row">
                          <strong>Theme</strong>
                          <select
                            aria-label="Panel theme"
                            value={settings.theme}
                            onChange={(e) => patch('theme', e.target.value as Settings['theme'])}
                          >
                            <option value="dark">Espresso</option>
                            <option value="green">Forest green</option>
                            <option value="light">Light</option>
                            <option value="system">System</option>
                          </select>
                        </label>
                        <label className="setting-row">
                          <strong>Density</strong>
                          <select
                            aria-label="Panel density"
                            value={settings.density}
                            onChange={(e) =>
                              patch('density', e.target.value as Settings['density'])
                            }
                          >
                            <option value="comfortable">Comfortable</option>
                            <option value="compact">Compact</option>
                            <option value="expanded">Expanded</option>
                          </select>
                        </label>
                        {!detached && (
                          <Toggle
                            label="Dock alongside board"
                            value={layout.docked}
                            onChange={(v) => changeLayout({ docked: v })}
                          />
                        )}
                        <Range
                          label="Text size"
                          value={layout.scale}
                          min={80}
                          max={120}
                          step={5}
                          unit="%"
                          onChange={(scale) => changeLayout({ scale })}
                        />
                        {!detached && (
                          <>
                            <Range
                              label="Panel width"
                              value={layout.width}
                              min={280}
                              max={640}
                              unit=" px"
                              onChange={(v) => changeLayout({ width: v })}
                            />
                            <Range
                              label="Panel height"
                              value={layout.height}
                              min={280}
                              max={1000}
                              unit=" px"
                              onChange={(v) => changeLayout({ height: v })}
                            />
                          </>
                        )}
                      </>
                    )}
                    {matches('lichess chess.com integration') && (
                      <>
                        <Toggle
                          label="Lichess integration"
                          value={settings.lichess}
                          onChange={(v) => patch('lichess', v)}
                        />
                        <Toggle
                          label="Chess.com integration"
                          value={settings.chesscom}
                          onChange={(v) => patch('chesscom', v)}
                        />
                      </>
                    )}
                    {matches('reset preferences panel layout dock') && (
                      <div className="panel-actions">
                        <button
                          className="soft-button"
                          onClick={() => {
                            onSettings({ ...defaults });
                            setNotice('Default preferences restored.');
                          }}
                        >
                          Reset preferences
                        </button>
                        {!detached && (
                          <button
                            className="soft-button"
                            onClick={() => changeLayout({ ...defaultLayout })}
                          >
                            Reset panel
                          </button>
                        )}
                      </div>
                    )}
                    {matches(
                      'local data save study studies workspace fen pgn copy history favorites',
                    ) && (
                      <details>
                        <summary>Local data & advanced workspace</summary>
                        <p className="panel-note">
                          Local preferences and completed reviews stay on this device.
                        </p>
                        <div className="panel-actions">
                          <button
                            className="soft-button"
                            onClick={() => {
                              if (confirm('Delete saved local games and reviews?'))
                                void clearGames().then(() =>
                                  setNotice('Local games and reviews cleared.'),
                                );
                            }}
                          >
                            Clear saved games
                          </button>
                          {context.allowed && context.fen && (
                            <CopyText label="Copy position FEN" value={context.fen} />
                          )}
                          {context.allowed && context.pgn && (
                            <CopyText label="Copy PGN" value={context.pgn} />
                          )}
                          <button
                            className="soft-button"
                            onClick={() => onWorkspace()}
                            title="Explicitly open the optional workspace in a tab"
                          >
                            Advanced workspace ↗
                          </button>
                        </div>
                        <StudyLibrary
                          fen={context.allowed ? context.fen : undefined}
                          opening={study.opening?.result?.n?.[1]}
                          state={library}
                          open={onWorkspace}
                        />
                      </details>
                    )}
                    <p className="panel-note">
                      <PrivacyLink />
                    </p>
                    <p className="panel-note">
                      Chess Helper {installedBuild} · based on AI Chess Assist
                    </p>
                  </>
                )}
            {notice && (
              <div className="panel-note" role="status">
                {notice}
              </div>
            )}
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
          </div>
          {layout.section !== 'Engine' && toolbar}
          {!detached && (
            <button
              className="panel-resize"
              aria-label="Resize panel"
              title="Drag to resize; arrow keys adjust size"
              onPointerDown={(e) => start(e, true)}
              onPointerMove={move}
              onPointerUp={end}
              onLostPointerCapture={() => {
                gesture.current = undefined;
              }}
              onKeyDown={(e) => {
                const d: Record<string, [number, number]> = {
                  ArrowRight: [20, 0],
                  ArrowLeft: [-20, 0],
                  ArrowDown: [0, 20],
                  ArrowUp: [0, -20],
                };
                if (d[e.key]) {
                  e.preventDefault();
                  post({ resize: { dx: d[e.key][0], dy: d[e.key][1] } });
                }
              }}
            >
              <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                <path d="M3 10 10 3M7 10l3-3" fill="none" stroke="currentColor" />
              </svg>
            </button>
          )}
        </>
      )}
    </div>
  );
}
