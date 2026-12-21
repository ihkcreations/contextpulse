import React from 'react';
import Icon from './Icons';
import { FocusHealthPill, IssueKey, Skeleton } from './ui';
import { COACH_PROMPT_CHIPS } from '../utils/rovo';
import { formatDuration, formatRelative, healthTone, pluralize } from '../utils/format';

function HealthCard({ stats, recentSwitches, now }) {
  const health = stats?.focusHealth || { level: 'steady', label: 'Steady', count: 0, message: '' };
  const switches = Array.isArray(recentSwitches) ? recentSwitches.slice(0, 5) : [];

  return (
    <section className={`cp-card fi-card fi-health fi-health--${healthTone(health.level)}`} aria-labelledby="fi-health-title">
      <header className="cp-card__head cp-card__head--tight">
        <h2 id="fi-health-title" className="cp-card__title">
          <Icon name="flame" size={16} />
          Focus Health
        </h2>
        <FocusHealthPill health={health} compact />
      </header>
      <p className="fi-health__message">{health.message || 'Keep context switching low to protect deep work.'}</p>

      <div className="fi-mini">
        <div className="fi-mini__cell">
          <span className="fi-mini__value">{Number(stats?.contextSwitchesLastHour) || 0}</span>
          <span className="fi-mini__label">Switches · 60 min</span>
        </div>
        <div className="fi-mini__cell">
          <span className="fi-mini__value">{Number(stats?.blockedAlertsToday) || 0}</span>
          <span className="fi-mini__label">Blocked alerts today</span>
        </div>
        <div className="fi-mini__cell">
          <span className="fi-mini__value">{Number(stats?.todaySessionsCount) || 0}</span>
          <span className="fi-mini__label">Sessions today</span>
        </div>
      </div>

      <div className="fi-switches">
        <div className="fi-switches__title">Recent context switches</div>
        {switches.length === 0 ? (
          <p className="fi-switches__empty">None yet — switching the timer to another issue is tracked automatically.</p>
        ) : (
          <ul className="fi-switches__list">
            {switches.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="fi-switch">
                <span className="fi-switch__keys">
                  {entry.fromKey ? <IssueKey tone="neutral">{entry.fromKey}</IssueKey> : <span className="fi-switch__start">start</span>}
                  <Icon name="external" size={11} className="fi-switch__arrow" />
                  <IssueKey>{entry.toKey}</IssueKey>
                </span>
                <span className="fi-switch__time">{formatRelative(entry.at, now)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function WorklogSyncCard({ stats }) {
  const logged = Number(stats?.todayLoggedMs) || 0;
  const pending = Number(stats?.todayPendingMs) || 0;
  const skipped = Number(stats?.todaySkippedMs) || 0;
  const total = logged + pending + skipped;
  const pct = (value) => (total > 0 ? Math.round((value / total) * 100) : 0);

  return (
    <section className="cp-card fi-card fi-sync" aria-labelledby="fi-sync-title">
      <header className="cp-card__head cp-card__head--tight">
        <h2 id="fi-sync-title" className="cp-card__title">
          <Icon name="check" size={16} />
          Worklog Sync · Today
        </h2>
        <span className="fi-sync__total">{formatDuration(total)}</span>
      </header>

      {total === 0 ? (
        <p className="fi-sync__empty">Nothing to sync yet. Finished sessions show up here with their worklog status.</p>
      ) : (
        <>
          <div className="fi-sync__bar" aria-hidden="true">
            <span className="fi-sync__seg fi-sync__seg--logged" style={{ width: `${pct(logged)}%` }} />
            <span className="fi-sync__seg fi-sync__seg--pending" style={{ width: `${pct(pending)}%` }} />
            <span className="fi-sync__seg fi-sync__seg--skipped" style={{ width: `${pct(skipped)}%` }} />
          </div>
          <ul className="fi-sync__legend">
            <li>
              <span className="fi-sync__swatch fi-sync__swatch--logged" />
              <span className="fi-sync__legendlabel">Logged to Jira</span>
              <strong>{formatDuration(logged)}</strong>
            </li>
            <li>
              <span className="fi-sync__swatch fi-sync__swatch--pending" />
              <span className="fi-sync__legendlabel">Pending review</span>
              <strong>{formatDuration(pending)}</strong>
            </li>
            <li>
              <span className="fi-sync__swatch fi-sync__swatch--skipped" />
              <span className="fi-sync__legendlabel">Not logged</span>
              <strong>{formatDuration(skipped)}</strong>
            </li>
          </ul>
        </>
      )}

      <p className="fi-sync__note">
        <Icon name="sparkle" size={13} />
        <span>
          Drafts are generated on Forge from live Jira data — status, summary, newest comment and unresolved blockers. No
          external AI service or API key is used, and nothing is logged until you confirm.
        </span>
      </p>
    </section>
  );
}

function CoachCard({ onOpenCoach, coachNote }) {
  return (
    <section className="coach-card" aria-labelledby="coach-title">
      <div className="coach-card__orb coach-card__orb--one" aria-hidden="true" />
      <div className="coach-card__orb coach-card__orb--two" aria-hidden="true" />
      <div className="coach-card__head">
        <span className="coach-card__icon">
          <Icon name="sparkle" size={16} />
        </span>
        <div>
          <h2 id="coach-title" className="coach-card__title">
            ContextPulse Coach
          </h2>
          <p className="coach-card__kicker">Rovo agent · included in this app</p>
        </div>
      </div>
      <p className="coach-card__text">
        Ask in plain language. The coach reads your live timer, focus sessions, blockers and Jira issues — and can create
        new tasks for you — through five Forge actions.
      </p>
      <button type="button" className="cp-btn coach-card__btn" onClick={() => onOpenCoach()}>
        <Icon name="sparkle" size={14} />
        Ask ContextPulse Coach
      </button>
      <div className="coach-card__chips">
        {COACH_PROMPT_CHIPS.map((prompt) => (
          <button key={prompt} type="button" className="coach-chip" onClick={() => onOpenCoach(prompt)} title="Open Rovo chat with this prompt">
            <span>{prompt}</span>
            <Icon name="external" size={11} />
          </button>
        ))}
      </div>
      {coachNote ? (
        <p className="coach-card__note" role="status">
          <Icon name="info" size={13} />
          <span>{coachNote}</span>
        </p>
      ) : null}
    </section>
  );
}

/** Right column: Focus Health, Worklog Sync and the Rovo Coach launcher. */
export default function FocusInsights({ stats, recentSwitches = [], now = Date.now(), loading = false, coachNote = '', onOpenCoach }) {
  if (loading && !stats) {
    return (
      <div className="fi-stack">
        {[0, 1].map((card) => (
          <div key={card} className="cp-card fi-card">
            <Skeleton width={120} height={15} />
            <Skeleton width="90%" height={12} style={{ marginTop: 14 }} />
            <Skeleton width="70%" height={12} style={{ marginTop: 8 }} />
            <Skeleton width="100%" height={54} style={{ marginTop: 16 }} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="fi-stack">
      <HealthCard stats={stats} recentSwitches={recentSwitches} now={now} />
      <WorklogSyncCard stats={stats} />
      <CoachCard onOpenCoach={onOpenCoach} coachNote={coachNote} />
    </div>
  );
}
