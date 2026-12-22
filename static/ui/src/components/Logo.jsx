import React from 'react';

/** ContextPulse mark: focus rings on a rounded square. Redrawn as vector from the supplied artwork. */
export default function Logo({ size = 28, className = '' }) {
  return (
    <svg
      className={`cp-logo ${className}`}
      width={size}
      height={size}
      viewBox="0 0 1046 1046"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="1046" height="1046" rx="160" fill="#0052cc" />
      <circle cx="523" cy="523" r="303.5" fill="none" stroke="#fff" strokeWidth="97" />
      <circle cx="523" cy="523" r="131" fill="#fff" />
    </svg>
  );
}
