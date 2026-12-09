import { useEffect, useState } from 'react';
import measurements from '../engine/measurements.json';
import { engineIds, engines, maia3 } from '../engine/catalog';
import {
  installedAssets,
  installAsset,
  manifest,
  removeAsset,
  type AssetRecord,
} from '../engine/assets';
const size = (bytes: number) => `${(bytes / 1048576).toFixed(2)} MiB`;
export function AssetManager({ clearAnalysis }: { clearAnalysis: () => void }) {
  const [records, setRecords] = useState<AssetRecord[]>([]),
    [installed, setInstalled] = useState<string[]>([]),
    [sizes, setSizes] = useState<Partial<Record<string, number>>>({}),
    [message, setMessage] = useState('');
  const refresh = () => {
    void installedAssets().then(setInstalled);
    window.dispatchEvent(new Event('aca-assets'));
  };
  useEffect(() => {
    void fetch(new URL('engine/bundled.json', document.baseURI))
      .then((response) => {
        if (response.ok) return response.json();
      })
      .then((values) => {
        if (values) setSizes(values);
      })
      .catch(() => {});
    void manifest()
      .then(setRecords)
      .catch((e) => setMessage(String(e)));
    const changed = () =>
      void installedAssets()
        .then(setInstalled)
        .catch(() => {});
    changed();
    window.addEventListener('aca-assets', changed);
    const onStorage = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes['aca-model-cache-revision']) changed();
    };
    globalThis.chrome?.storage?.onChanged.addListener(onStorage);
    return () => {
      window.removeEventListener('aca-assets', changed);
      globalThis.chrome?.storage?.onChanged.removeListener(onStorage);
    };
  }, []);
  const maia = records.find((record) => record.id === maia3.id);
  return (
    <details>
      <summary>Model Library</summary>
      {engineIds.map((id) => {
        const entry = engines[id];
        const bytes = sizes[id];
        return (
          <div key={id} className="asset-row">
            <b>
              {entry.name} · {entry.version}
            </b>
            <small>
              {bytes ? `Installed · ${size(bytes)}` : 'Not installed'} · {entry.license}
            </small>
            <small>{entry.requirements}</small>
            <small>
              Objective evaluation, principal variations and practice.{' '}
              {measurements.engines[id].strength}
            </small>
            <small>
              Chromium benchmark · {measurements.engines[id].init} ms start ·{' '}
              {measurements.engines[id].nps.toLocaleString()} nodes/s at depth 12
            </small>
          </div>
        );
      })}
      <button
        type="button"
        className="soft-button"
        onClick={() => {
          clearAnalysis();
          setMessage('Analysis cache cleared.');
        }}
      >
        Clear analysis cache
      </button>
      <details open={maia !== undefined || undefined}>
        <summary>Human model</summary>
        <p className="panel-note">
          The extension verifies model integrity before inference. Select Human mode to load Maia3 on
          your device.
        </p>
        {maia ? (
          <div className="asset-row">
            <b>
              {maia3.name} · {maia3.version}
            </b>
            <small>
              {maia3.license} · {maia3.requirements}. Legal one-move policy · rating inputs{' '}
              {maia3.ratingRange.min}–{maia3.ratingRange.max}.
            </small>
            <small>
              Chromium benchmark · {measurements.humans.maia3.inference} ms median prediction
            </small>
            <small>
              {size(maia.bytes)} ·{' '}
              {maia.bundled || installed.includes(maia.id) ? 'Installed' : 'Not installed'}
            </small>
            {maia.bundled ? (
              <span>Included · SHA-256 verified before use</span>
            ) : installed.includes(maia.id) ? (
              <button
                className="soft-button"
                onClick={() => void removeAsset(maia.id).then(refresh)}
              >
                Remove Maia3 data
              </button>
            ) : (
              <input
                aria-label={`Install ${maia.id}`}
                type="file"
                accept=".onnx"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setMessage('Verifying local asset…');
                  void installAsset(maia, file)
                    .then(() => {
                      setMessage(`${maia.name} installed.`);
                      refresh();
                    })
                    .catch((e) => setMessage(String(e.message)));
                }}
              />
            )}
          </div>
        ) : (
          <p className="panel-note">The verified Maia3 manifest entry is missing from this build.</p>
        )}
      </details>
      <p className="panel-note" role="status">
        {message}
      </p>
    </details>
  );
}
