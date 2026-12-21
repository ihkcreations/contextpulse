import React from 'react';
import Icon from './Icons';
import { EmptyState, InfoBanner, Skeleton, Spinner } from './ui';
import { formatDuration } from '../utils/format';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function dayLabel(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  if (!y) return day;
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function formatRate(value) {
  return value === null || value === undefined ? 'n/a' : `${Number(value).toFixed(1)}`;
}

function formatDelta(comparison) {
  if (!comparison) return 'Needs a week of data on both sides to compare.';
  const change = comparison.switchesPerFocusHourChange;
  if (comparison.direction === 'flat') return 'About the same as last week.';
  const abs = Math.abs(change).toFixed(1);
  return comparison.direction === 'better'
    ? `${abs} fewer switches per focus hour than last week.`
    : `${abs} more switches per focus hour than last week.`;
}

/**
 * Weekly focus trend: focus time per day (last 7 days), switches per focus
 * hour vs last week, and why the user switched. Everything here comes from the
 * user's own ContextPulse timer, and the card says so.
 */
export default function FocusTrend({ onStartFocus, startLabel, trend, loading, error, busy, onSeed, onClear, onRetry }) {
  if (loading && !trend) {
    return (
      <section className="cp-card wt-card" aria-busy="true" aria-label="Weekly focus trend">
        <Skeleton width={180} height={16} />
        <Skeleton width="100%" height={96} style={{ marginTop: 18 }} />
      </section>
    );
  }
  if (error && !trend) {
    return (
      <section className="cp-card wt-card">
        <EmptyState compact icon="alert" title="Could not load your focus trend" action={
          <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={onRetry}>Retry</button>
        }>
          {error}
        </EmptyState>
      </section>
    );
  }

  const days = (trend?.days || []).slice(7);
  const maxMs = Math.max(1, ...days.map((day) => day.focusMs));
  const thisWeek = trend?.thisWeek || {};
  const reasons = (trend?.reasons || []).filter((item) => item.count > 0);
  const reasonMax = Math.max(1, ...reasons.map((item) => item.count), trend?.reasonsUnspecified || 0);

  return (
    <section className="cp-card wt-card" aria-labelledby="wt-title">
      <header className="cp-card__head">
        <div>
          <h2 id="wt-title" className="cp-card__title">
            <Icon name="chart" size={16} />
            Weekly focus trend
          </h2>
          <p className="cp-card__desc">
            Based on timers you start in ContextPulse. Slack, email and meetings are not visible here.
          </p>
        </div>
        {trend?.hasDemo ? <span className="wt-badge">Sample data</span> : null}
      </header>

      {!trend?.hasData ? (
        <EmptyState
          compact
          art="chart"
          title="No focus history yet"
          action={
            <>
              {onStartFocus ? (
                <button type="button" className="cp-btn cp-btn--primary" onClick={onStartFocus}>
                  <Icon name="play" size={12} />
                  {startLabel || 'Start a focus session'}
                </button>
              ) : null}
              <button type="button" className="cp-btn cp-btn--secondary" onClick={onSeed} disabled={busy}>
                {busy ? <Spinner size={13} /> : null}
                Preview with sample data
              </button>
            </>
          }
        >
          Start a timer on any issue and your week fills in here. Want to see how it looks first? Sample data is
          labelled and can be removed in one click.
        </EmptyState>
      ) : (
        <>
          <dl className="wt-stats">
            <div>
              <dt>Focus this week</dt>
              <dd>{formatDuration(thisWeek.focusMs || 0)}</dd>
            </div>
            <div>
              <dt>Switches per focus hour</dt>
              <dd>{formatRate(thisWeek.switchesPerFocusHour)}</dd>
            </div>
            <div>
              <dt>Interruptions logged</dt>
              <dd>{thisWeek.interruptions || 0}</dd>
            </div>
          </dl>
          <p className="wt-delta">{formatDelta(trend.comparison)}</p>

          <ol className="wt-bars" aria-label="Focus time per day, last 7 days">
            {days.map((day, index) => {
              const height = day.focusMs > 0 ? Math.max(4, Math.round((day.focusMs / maxMs) * 100)) : 0;
              const isToday = index === days.length - 1;
              return (
                <li key={day.day} className={`wt-bar ${isToday ? 'wt-bar--today' : ''}`} title={`${day.day}: ${formatDuration(day.focusMs)} focus, ${day.switches} switches`}>
                  <span className="wt-bar__value">{day.focusMs > 0 ? formatDuration(day.focusMs) : ''}</span>
                  <span className="wt-bar__track">
                    <span className="wt-bar__fill" style={{ height: `${height}%` }} />
                  </span>
                  <span className="wt-bar__label">{isToday ? 'Today' : dayLabel(day.day)}</span>
                </li>
              );
            })}
          </ol>

          <div className="wt-reasons">
            <h3 className="wt-reasons__title">Why you switched this week</h3>
            {reasons.length === 0 && !trend.reasonsUnspecified ? (
              <p className="wt-muted">No switches yet. When you change issues, a one-tap question records why.</p>
            ) : (
              <ul>
                {reasons.map((item) => (
                  <li key={item.reason}>
                    <span>{item.label}</span>
                    <span className="wt-reasons__bar"><span style={{ width: `${Math.round((item.count / reasonMax) * 100)}%` }} /></span>
                    <span className="wt-reasons__count">{item.count}</span>
                  </li>
                ))}
                {trend.reasonsUnspecified ? (
                  <li className="wt-reasons__none">
                    <span>No reason given</span>
                    <span className="wt-reasons__bar"><span style={{ width: `${Math.round((trend.reasonsUnspecified / reasonMax) * 100)}%` }} /></span>
                    <span className="wt-reasons__count">{trend.reasonsUnspecified}</span>
                  </li>
                ) : null}
              </ul>
            )}
          </div>

          {trend.hasDemo ? (
            <InfoBanner tone="info" icon="info" title="Sample data is shown" onAction={onClear} actionLabel={busy ? 'Removing...' : 'Remove sample data'}>
              These past days are generated for preview only and never mixed into your real numbers once removed.
            </InfoBanner>
          ) : null}
        </>
      )}
    </section>
  );
}
