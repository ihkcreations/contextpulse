import React from 'react';

const GRIP = (
  <>
    {[5.3, 10.7].map((cx) =>
      [3.6, 8, 12.4].map((cy) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.15" fill="currentColor" stroke="none" />),
    )}
  </>
);

const ICONS = {
  shuffle: (
    <>
      <path d="M1.8 4.2h2.2c3.3 0 4 7.6 7.3 7.6h2.9" />
      <path d="M12 9.8l2.2 2-2.2 2" />
      <path d="M1.8 11.8h2.2c1 0 1.8-.7 2.4-1.7M9.2 6c.6-1 1.3-1.8 2.1-1.8h2.9" />
      <path d="M12 2.2l2.2 2-2.2 2" />
    </>
  ),
  shieldban: (
    <>
      <path d="M8 1.9l4.9 1.9v3.7c0 2.9-2 5-4.9 6.5-2.9-1.5-4.9-3.6-4.9-6.5V3.8z" />
      <path d="M5.6 5.6l4.8 4.8" />
    </>
  ),
  logcheck: (
    <>
      <path d="M5.6 2.3h4.8v2H5.6z" />
      <path d="M10.4 3.3h1.6a1.2 1.2 0 0 1 1.2 1.2v8.3a1.2 1.2 0 0 1-1.2 1.2H4a1.2 1.2 0 0 1-1.2-1.2V4.5A1.2 1.2 0 0 1 4 3.3h1.6" />
      <path d="M5.5 9l1.9 1.9 3.2-3.5" />
    </>
  ),
  timer: (
    <>
      <circle cx="8" cy="9" r="5" />
      <path d="M8 9V6.4M6.3 1.8h3.4M12.2 3.8l.9-.9" />
    </>
  ),
  trophy: (
    <>
      <path d="M5 2.4h6v3.6a3 3 0 0 1-6 0z" />
      <path d="M5 3.5H2.8c0 2 .8 3.1 2.4 3.4M11 3.5h2.2c0 2-.8 3.1-2.4 3.4M8 9v2.6M5.6 13.6h4.8M6.6 11.6h2.8" />
    </>
  ),
  medal: (
    <>
      <circle cx="8" cy="10" r="3.4" />
      <path d="M5.6 7.6L4 2h3l1 2.6L9 2h3l-1.6 5.6M8 8.6v2.8" />
    </>
  ),
  users: (
    <>
      <circle cx="6" cy="5.2" r="2.3" />
      <path d="M1.8 13c.2-2.2 1.9-3.6 4.2-3.6s4 1.4 4.2 3.6" />
      <path d="M10.6 3.1a2.2 2.2 0 0 1 0 4.2M11.6 9.6c1.5.3 2.5 1.5 2.7 3.4" />
    </>
  ),
  compass: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M10.4 5.6L9 9 5.6 10.4 7 7z" />
    </>
  ),
  calendar: (
    <>
      <path d="M2.5 4h11v9.5h-11zM2.5 7h11M5.5 2v3M10.5 2v3" />
      <path d="M6 10.2l1.4 1.4L10 9" />
    </>
  ),
  eye: (
    <>
      <path d="M1.5 8s2.3-4.5 6.5-4.5S14.5 8 14.5 8 12.2 12.5 8 12.5 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" />
    </>
  ),
  dive: (
    <>
      <path d="M8 1.8v5M5.9 4.9L8 7l2.1-2.1" />
      <path d="M1.5 10c1.5-1.4 3-1.4 4.5 0s3 1.4 4.5 0 3-1.4 4 0M1.5 13.4c1.5-1.4 3-1.4 4.5 0s3 1.4 4.5 0 3-1.4 4 0" />
    </>
  ),
  lock: (
    <>
      <path d="M3.8 7h8.4v6.2H3.8z" />
      <path d="M5.6 7V5.3a2.4 2.4 0 0 1 4.8 0V7" />
    </>
  ),
  rocket: (
    <>
      <path d="M9.6 2.4c2.4-.4 4 .2 4 .2s.6 1.6.2 4c-.6 2.4-3.4 5-3.4 5L5 6.2s2.2-3.2 4.6-3.8z" />
      <circle cx="10.4" cy="5.6" r="1" />
      <path d="M5 6.2L2.6 6.8l1.8 1.8M9.8 11l-.6 2.4-1.8-1.8M3.4 11.8c-.6.6-.8 1.8-.8 1.8s1.2-.2 1.8-.8" />
    </>
  ),
  pulse: <path d="M1.4 8.6h2.9l1.7-4.6 2.9 8.8 2-5.9 1.1 1.7h2.6" />,
  plus: <path d="M8 3.2v9.6M3.2 8h9.6" />,
  grip: GRIP,
  minimize: <path d="M3 8h10" />,
  expand: <path d="M4 6l4 4 4-4" />,
  collapse: <path d="M4 10l4-4 4 4" />,
  play: <path d="M5.2 3.2v9.6L13 8z" fill="currentColor" stroke="none" />,
  pause: <path d="M5.5 3.4v9.2M10.5 3.4v9.2" strokeWidth="2.4" />,
  stop: <rect x="4" y="4" width="8" height="8" rx="1.6" fill="currentColor" stroke="none" />,
  check: <path d="M3 8.4l3.3 3.3L13 4.8" />,
  alert: (
    <>
      <path d="M8 2.3l6 10.5H2z" />
      <path d="M8 6.5v3.1" />
      <circle cx="8" cy="11.4" r="0.65" fill="currentColor" stroke="none" />
    </>
  ),
  shield: (
    <>
      <path d="M8 1.9l4.9 1.9v3.7c0 2.9-2 5-4.9 6.5-2.9-1.5-4.9-3.6-4.9-6.5V3.8z" />
      <path d="M5.7 8l1.7 1.7 3-3.1" />
    </>
  ),
  sparkle: <path d="M8 1.6l1.6 4.1 4.1 1.6-4.1 1.6L8 13l-1.6-4.1L2.3 7.3l4.1-1.6z" fill="currentColor" stroke="none" />,
  clock: (
    <>
      <circle cx="8" cy="8" r="5.6" />
      <path d="M8 4.9V8l2.1 1.3" />
    </>
  ),
  refresh: (
    <>
      <path d="M13.2 8a5.2 5.2 0 1 1-1.5-3.7" />
      <path d="M13.4 2.8v3.1h-3.1" />
    </>
  ),
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  pencil: (
    <>
      <path d="M9.8 2.7l3.5 3.5-7.7 7.7H2.1V10.4z" />
      <path d="M8.2 4.3l3.5 3.5" />
    </>
  ),
  external: (
    <>
      <path d="M9.2 2.6h4.2v4.2" />
      <path d="M13.4 2.6L7.2 8.8" />
      <path d="M11.6 9.3v3.1a.9.9 0 0 1-.9.9H3.4a.9.9 0 0 1-.9-.9V4.9a.9.9 0 0 1 .9-.9h3.1" />
    </>
  ),
  flame: <path d="M8.6 1.9c.4 2.3 3 3.4 3 6.4a3.6 3.6 0 0 1-7.2 0c0-1.3.7-2.2 1.5-3 .2 1 .8 1.5 1.4 1.6-.3-1.8.2-3.5 1.3-5z" />,
  coffee: (
    <>
      <path d="M2.8 6.2h7.8v3a3 3 0 0 1-3 3H5.8a3 3 0 0 1-3-3z" />
      <path d="M10.6 7.1h1.2a1.6 1.6 0 1 1 0 3.2h-1.2" />
      <path d="M4.7 2.6v1.7M7.2 2.6v1.7" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="5.8" />
      <path d="M8 7.3v3.3" />
      <circle cx="8" cy="5.1" r="0.7" fill="currentColor" stroke="none" />
    </>
  ),
  list: <path d="M5.6 4h8M5.6 8h8M5.6 12h8M2.3 4h.7M2.3 8h.7M2.3 12h.7" />,
  target: (
    <>
      <circle cx="8" cy="8" r="5.6" />
      <circle cx="8" cy="8" r="2.3" />
      <circle cx="8" cy="8" r="0.7" fill="currentColor" stroke="none" />
    </>
  ),
  bolt: <path d="M9 1.6L3.4 9h3.8l-.4 5.4L12.6 7H8.8z" />,
  chart: <path d="M2.5 13.5h11M4.5 13.5V8.2M8 13.5V4.2M11.5 13.5V6.4" />,
};

/** Inline SVG icon set (16x16 grid, currentColor, no external assets). */
export default function Icon({ name, size = 16, className = '', strokeWidth = 1.6, title }) {
  const content = ICONS[name] || ICONS.info;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`cp-icon ${className}`}
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {content}
    </svg>
  );
}
