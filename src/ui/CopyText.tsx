import { useState } from 'react';

export function CopyText({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState<'copied' | 'manual'>();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  };
  return (
    <>
      <button className="soft-button" type="button" onClick={() => void copy()}>
        {label}
      </button>
      {status === 'copied' && <small role="status">Copied.</small>}
      {status === 'manual' && (
        <label className="copy-text-fallback">
          Copy the selected text
          <textarea readOnly value={value} autoFocus onFocus={(event) => event.target.select()} />
        </label>
      )}
    </>
  );
}
