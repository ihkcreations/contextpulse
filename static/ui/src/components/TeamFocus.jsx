import React from 'react';
import Icon from './Icons';
import { Skeleton } from './ui';
import { formatDuration } from '../utils/format';

/** Aggregate-only team view, shown only to people who opted in to sharing. */
export default function TeamFocus({ summary, loading }) {
  if (loading && !summary) {
    return (
      <section className="cp-card tm-card">
        <Skeleton width={140} height={15} />
        <Skeleton width="100%" height={60} style={{ marginTop: 14 }} />
      </section>
    );
  }
  if (!summary || !summary.optedIn) return null;
  const maxMs = Math.max(1, ...(summary.series || []).map((item) => item.focusMs));
  const reasons = (summary.reasons || []).filter((item) => item.count > 0);
  return (
    <section className="cp-card tm-card" aria-labelledby="tm-title">
      <h2 id="tm-title" className="cp-card__title">
        <Icon name="chart" size={16} />
        Team focus, last {summary.days} days
      </h2>
      <p className="cp-card__desc">
        {summary.members} {summary.members === 1 ? 'person shares' : 'people share'} anonymous totals. No names or issue
        details.
      </p>
      {summary.smallGroup ? (
        <p className="tm-note">
          <Icon name="info" size={13} />
          <span>Fewer than 3 people share, so these numbers could be traced to one person. Treat them as indicative.</span>
        </p>
      ) : null}
      <dl className="wt-stats">
        <div>
          <dt>Focus time</dt>
          <dd>{formatDuration(summary.totals.focusMs)}</dd>
        </div>
        <div>
          <dt>Median switches per hour</dt>
          <dd>{summary.medianSwitchesPerFocusHour === null ? 'n/a' : Number(summary.medianSwitchesPerFocusHour).toFixed(1)}</dd>
        </div>
      </dl>
      <ol className="wt-bars wt-bars--mini" aria-label="Team focus time per day">
        {(summary.series || []).map((item) => (
          <li key={item.day} className="wt-bar" title={`${item.day}: ${formatDuration(item.focusMs)}`}>
            <span className="wt-bar__track">
              <span className="wt-bar__fill" style={{ height: `${item.focusMs > 0 ? Math.max(4, Math.round((item.focusMs / maxMs) * 100)) : 0}%` }} />
            </span>
          </li>
        ))}
      </ol>
      {reasons.length > 0 ? (
        <p className="wt-muted">
          Top switch reasons: {reasons.slice(0, 3).map((item) => `${item.label} (${item.count})`).join(', ')}.
        </p>
      ) : null}
      {summary.topBlockers?.length > 0 ? (
        <p className="wt-muted">
          Issues that blocked work most: {summary.topBlockers.map((item) => `${item.issueKey} (${item.count})`).join(', ')}.
        </p>
      ) : null}
      {summary.hasDemo ? <p className="wt-muted">Includes sample data.</p> : null}
    </section>
  );
}
