import React from 'react';
import Icon from './Icons';
import { EmptyState, IssueKey, Skeleton } from './ui';
import { formatDuration, statusCategoryColor, truncate } from '../utils/format';

/** Daily focus time breakdown by issue, rendered with lightweight CSS bars. */
export default function FocusBreakdownChart({
  onStartFocus,
  startLabel,
  breakdown = [],
  totalMs = 0,
  loading = false,
  onOpenIssue,
  activeKey = '',
  activeTodayMs = 0,
}) {
  const rawItems = Array.isArray(breakdown) ? breakdown : [];
  // Keep the active issue's bar live: finalized sessions today + the timer's
  // current elapsed portion today (same math as the KPI and the task table).
  const items = rawItems.map((item) => {
    const isActive = Boolean(item.hasActive) || (activeKey && item.issueKey === activeKey);
    if (!isActive) return item;
    const finalized = Number(item.finalizedMs ?? item.ms) || 0;
    return { ...item, ms: finalized + (Number(activeTodayMs) || 0), hasActive: true };
  });
  const maxMs = Math.max(1, ...items.map((item) => Number(item.ms) || 0));
  const effectiveTotalMs = totalMs > 0 ? totalMs : items.reduce((sum, item) => sum + (Number(item.ms) || 0), 0);

  const legendMap = new Map();
  for (const item of items) {
    if (item.statusName) {
      legendMap.set(item.statusName, item.statusCategoryKey);
    }
  }

  return (
    <section className="cp-card cp-chart" aria-labelledby="cp-chart-title">
      <header className="cp-card__head">
        <div>
          <h2 id="cp-chart-title" className="cp-card__title">
            <Icon name="chart" size={16} />
            Today&apos;s Focus Breakdown
          </h2>
          <p className="cp-card__desc">Where today&apos;s focus time went, grouped by issue and coloured by workflow status.</p>
        </div>
        {items.length > 0 ? <span className="cp-chart__total">{formatDuration(effectiveTotalMs)}</span> : null}
      </header>

      {loading && items.length === 0 ? (
        <div className="cp-bars cp-bars--skeleton">
          {[0, 1, 2].map((row) => (
            <div key={row} className="cp-bar-row">
              <Skeleton width={150} height={14} />
              <Skeleton width="100%" height={10} />
              <Skeleton width={48} height={14} />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          compact
          art="chart"
          title="No focus time today yet"
          action={
            onStartFocus ? (
              <button type="button" className="cp-btn cp-btn--primary" onClick={onStartFocus}>
                <Icon name="play" size={12} />
                {startLabel || 'Start a focus session'}
              </button>
            ) : null
          }
        >
          Start the floating timer or focus an issue to see your daily time breakdown here.
        </EmptyState>
      ) : (
        <>
          <ul className="cp-bars">
            {items.map((item) => {
              const ms = Number(item.ms) || 0;
              const share = effectiveTotalMs > 0 ? Math.round((ms / effectiveTotalMs) * 100) : 0;
              const width = Math.max(3, Math.round((ms / maxMs) * 100));
              const color = statusCategoryColor(item.statusCategoryKey);
              return (
                <li key={item.issueKey}>
                  <button
                    type="button"
                    className="cp-bar-row cp-bar-row--btn"
                    onClick={() => onOpenIssue && onOpenIssue(item.issueKey)}
                    title={`${item.issueKey} · ${item.statusName || 'Unknown status'} · ${formatDuration(ms)} — open in Jira`}
                  >
                    <span className="cp-bar-row__label">
                      <IssueKey>{item.issueKey}</IssueKey>
                      <span className="cp-bar-row__summary">{truncate(item.summary || '', 46)}</span>
                      {item.hasActive ? <span className="cp-bar-row__live">Active</span> : null}
                    </span>
                    <span className="cp-bar-row__track" aria-hidden="true">
                      <span className="cp-bar-row__fill" style={{ width: `${width}%`, background: color }} />
                    </span>
                    <span className="cp-bar-row__value">
                      <strong>{formatDuration(ms)}</strong>
                      <span>{share}%</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <footer className="cp-chart__legend">
            {[...legendMap.entries()].map(([statusName, categoryKey]) => (
              <span key={statusName} className="cp-chart__legenditem">
                <span className="cp-chart__dot" style={{ background: statusCategoryColor(categoryKey) }} />
                {statusName}
              </span>
            ))}
          </footer>
        </>
      )}
    </section>
  );
}
