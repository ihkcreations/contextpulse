import React, { useRef } from 'react';

/** Horizontal tab bar (WAI-ARIA tabs pattern: arrow keys, Home/End, roving tabindex). */
export default function AppTabs({ tabs, active, onChange, idPrefix = 'ws' }) {
  const refs = useRef({});

  const onKeyDown = (event) => {
    const index = tabs.findIndex((tab) => tab.id === active);
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    onChange(tabs[next].id);
    refs.current[tabs[next].id]?.focus();
  };

  return (
    <div className="ws-tabs" role="tablist" aria-label="Focus Workspace sections" onKeyDown={onKeyDown}>
      <div className="ws-tabs__inner" data-tour="tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(node) => {
              refs.current[tab.id] = node;
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            tabIndex={active === tab.id ? 0 : -1}
            className={`ws-tab ${active === tab.id ? 'is-active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
            {tab.badge ? <span className={`ws-tab__badge ${tab.id === 'coach' ? 'ws-tab__badge--ai' : ''}`}>{tab.badge}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
