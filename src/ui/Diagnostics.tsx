import type { EngineDiagnostics, PageContext, Settings } from '../types';
import { CopyText } from './CopyText';
import { installedBuild } from '../runtime/lifetime';
export function Diagnostics({
  context,
  engine,
  error,
  engineId,
}: {
  context: PageContext;
  engine: EngineDiagnostics;
  error: string;
  engineId: Settings['engineId'];
}) {
  const d = context.diagnostics;
  // Copy only structured status. Page data, raw errors and account identifiers stay out of the report.
  const report = Object.entries({
    Build: installedBuild,
    Platform: context.platform,
    Board: d?.boardState,
    Context: d?.contextKind,
    Availability: d?.availability,
    Validation: d?.positionState,
    'Failure stage': d?.failureStage,
    Engine: engineId,
    'Engine initialized': engine.initialized ? 'yes' : 'no',
    Search: engine.search,
  })
    .map(([field, value]) => field + ': ' + (value ?? 'unknown'))
    .join('\n');
  return (
    <details className="panel-diagnostics" data-testid="pipeline-diagnostics">
      <summary>Pipeline diagnostics</summary>
      <dl>
        <dt>Installed build</dt>
        <dd data-testid="installed-build">{installedBuild}</dd>
        {context.build && context.build !== installedBuild && (
          <>
            <dt>Page integration build</dt>
            <dd>{context.build}</dd>
          </>
        )}
        <dt>Platform</dt>
        <dd>
          {context.platform === 'chesscom'
            ? 'Chess.com'
            : context.platform === 'lichess'
              ? 'Lichess'
              : 'Unknown'}
        </dd>
        <dt>Board</dt>
        <dd>{d?.boardDetected ? 'Detected' : 'Not detected'}</dd>
        <dt>Board recognition</dt>
        <dd>
          {d?.boardState || 'Unknown'} · {d?.boardLayout || 'No layout'}
        </dd>
        <dt>Orientation</dt>
        <dd>
          {context.orientation} · {d?.orientationSource || 'Unknown'}
        </dd>
        <dt>Context identification</dt>
        <dd>{d?.contextKind || 'Unknown'}</dd>
        <dt>Analysis availability</dt>
        <dd>{d?.availability || context.reason}</dd>
        <dt>Failure reason</dt>
        <dd>
          {!context.allowed
            ? [d?.failureStage, context.reason].filter(Boolean).join(' · ')
            : engine.error || error || 'None'}
        </dd>
        <dt>Position validation</dt>
        <dd>{d?.positionState || 'Unverified'}</dd>
        <dt>Position</dt>
        <dd>{d?.positionValid ? 'Validated' : d?.detail || context.reason}</dd>
        <dt>Data source</dt>
        <dd>{d?.source || 'None'}</dd>
        <dt>Metadata available</dt>
        <dd>{d?.metadataSources?.join(', ') || 'None'}</dd>
        <dt>Move history</dt>
        <dd>{d?.historyState || 'Unknown'}</dd>
        <dt>Completed-game evidence</dt>
        <dd>
          Page result: {d?.terminalResult ? 'present' : 'absent'} · completed PGN:{' '}
          {d?.completedPgn ? 'present' : 'absent'}
        </dd>
        <dt>FEN</dt>
        <dd>
          <code>{context.fen || 'Unavailable'}</code>
        </dd>
        <dt>Engine</dt>
        <dd>{engineId}</dd>
        <dt>Engine initialization</dt>
        <dd>
          {engine.initialized
            ? 'Ready'
            : engine.search === 'initializing'
              ? 'Initializing'
              : 'Not initialized'}
        </dd>
        <dt>Search</dt>
        <dd>{engine.search}</dd>
        <dt>Last engine response</dt>
        <dd>
          <code>{engine.lastResponse || 'No response yet'}</code>
        </dd>
        <dt>Overlay</dt>
        <dd>{d?.overlay || 'No board output'}</dd>
        {d?.nativeError && (
          <>
            <dt>Native position reader</dt>
            <dd>{d.nativeError}</dd>
          </>
        )}
      </dl>
      <div className="panel-actions">
        <CopyText label="Copy diagnostics" value={report} />
      </div>
    </details>
  );
}
