import React from 'react';

const GRIP = (
  <>
    {[5.3, 10.7].map((cx) =>
      [3.6, 8, 12.4].map((cy) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.15" fill="currentColor" stroke="none" />),
    )}
  </>
);

const ICONS = {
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
