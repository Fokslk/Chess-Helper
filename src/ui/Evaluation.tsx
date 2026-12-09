import { formatScore, scoreClass } from '../analysis/classification';
import type { Settings, Variation } from '../types';
export function Evaluation({
  value,
  settings,
  side = 'white',
  testId,
}: {
  value?: Variation;
  settings: Settings;
  side?: 'white' | 'black';
  testId?: string;
}) {
  const sign = settings.perspective === 'player' && side === 'black' ? -1 : 1;
  return (
    <strong
      className={scoreClass(value, sign)}
      data-testid={testId}
      title={`${settings.perspective === 'player' ? side : 'White'} perspective${value?.mate !== undefined ? ' · forced mate' : ''}`}
    >
      {formatScore(value, sign)}
    </strong>
  );
}
