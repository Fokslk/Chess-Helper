import type { ReactNode } from 'react';
export function Mark({ small = false }: { small?: boolean }) {
  return (
    <svg
      width={small ? 26 : 38}
      height={small ? 26 : 38}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="12" fill="var(--accent)" />
      <path
        d="M11 30h19M13 26l2-8-3-3 8-7 6 4 3 12H18l4-8-5 2"
        stroke="var(--accent-text)"
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx="23" cy="13" r="1.2" fill="var(--accent-text)" />
    </svg>
  );
}
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    review: <path d="M3 3v18h18M6 15l4-5 4 3 6-8" />,
    key: <path d="M14 10a5 5 0 1 1 3 3l-8 8H4v-5l7-7m4-4h.01" />,
    human: <path d="M4 21v-3a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v3M8 6a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z" />,
    neural: <path d="m12 2 2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2Z" />,
    style: <path d="M5 20h14M7 16l2-7-2-2 6-4 4 4 2 9H7Z" />,
    trap: <path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z" />,
    book: <path d="M12 6c-3-2-6-3-10-2v14c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2Zm0 0v14" />,
    lines: <path d="M8 5h12M8 12h12M8 19h12M4 5h.01M4 12h.01M4 19h.01" />,
    balance: <path d="M12 3v18M5 21h14M4 6h16M6 6l-4 8h8L6 6Zm12 0-4 8h8l-4-8Z" />,
    sword: <path d="M14 5 21 3l-2 7L8 21l-3-3L14 5ZM4 13l7 7" />,
    target: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="4" />
        <path d="M12 12h.01" strokeWidth="3" />
      </>
    ),
    sacrifice: <path d="M12 2 22 12 12 22 2 12 12 2Zm-4 10h8" />,
    king: <path d="M12 2v6M9 5h6M7 20h10l1-5c3-4-2-8-6-4-4-4-9 0-6 4l1 5Z" />,
    exchange: <path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4" />,
    pawn: <path d="M9 6a3 3 0 1 0 6 0 3 3 0 0 0-6 0Zm3 3c0 3-1 5-4 7l-2 4h12l-2-4c-3-2-4-4-4-7Z" />,
    flag: <path d="M5 21V3m0 1c5-4 8 4 14 0v10c-6 4-9-4-14 0" />,
    threat: <path d="M12 3 2.5 20h19L12 3Zm0 6v5m0 3h.01" />,
    overview: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    analysis: (
      <>
        <path d="M4 19V9m8 10V4m8 15v-7M3 21h18" />
      </>
    ),
    engine: (
      <>
        <rect x="6" y="6" width="12" height="12" rx="2" />
        <path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4" />
        <rect x="10" y="10" width="4" height="4" />
      </>
    ),
    appearance: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3v18" />
        <path d="M12 3a9 9 0 0 1 0 18" fill="currentColor" />
      </>
    ),
    settings: (
      <>
        <path d="M4 7h16M4 17h16" />
        <circle cx="8" cy="7" r="3" fill="var(--surface)" />
        <circle cx="16" cy="17" r="3" fill="var(--surface)" />
      </>
    ),
    shield: (
      <>
        <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    flip: (
      <>
        <path d="M4 7h15l-4-4M20 17H5l4 4M20 7v4M4 17v-4" />
      </>
    ),
    import: (
      <>
        <path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5" />
      </>
    ),
    play: <path d="m8 5 11 7-11 7V5Z" />,
    pause: (
      <>
        <path d="M8 5v14M16 5v14" />
      </>
    ),
    expand: (
      <>
        <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />
      </>
    ),
    close: <path d="m6 6 12 12M6 18 18 6" />,
    streamer: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    streamerOff: (
      <>
        <path d="m3 3 18 18" />
        <path d="M10.6 5.2A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-3.1 3.7M6.4 6.4C3.5 8.3 2 12 2 12s3.5 7 10 7c1.5 0 2.9-.4 4.1-1" />
      </>
    ),
    grip: (
      <>
        <path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" strokeWidth="3" />
      </>
    ),
    detach: (
      <>
        <rect x="3" y="4" width="10" height="16" rx="2" />
        <path d="M16 8h5v8h-5M13 12h8m-3-3 3 3-3 3" />
      </>
    ),
    attach: (
      <>
        <rect x="3" y="4" width="10" height="16" rx="2" />
        <path d="M16 8h5v8h-5M21 12H13m3-3-3 3 3 3" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.overview}
    </svg>
  );
}
export function Toggle({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="setting-row">
      <span>
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}
export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="range-row">
      <span>
        {label}
        <b>
          {value}
          {unit}
        </b>
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
