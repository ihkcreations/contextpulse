import React from 'react';
import Icon from './Icons';
import { FocusHealthPill, IssueKey, Skeleton, Spinner } from './ui';
import { formatClock, formatDuration, formatTimeOfDay, truncate } from '../utils/format';

function healthSummary(health) {
  const count = Number(health?.count) || 0;
  if (count === 0) return 'No switches in the last hour';
  if (count === 1) return '1 switch, focus is holding';
  return `${count} switches, ${String(health?.label || 'Fragmented').toLowerCase()} focus`;
}

function Skeletons() {
  return (
    <section className="td" aria-label="Focus key metrics">
      <div className="td-top">
        <div className="td-card" aria-hidden="true"><Skeleton width={90} height={12} /><Skeleton width="40%" height={44} style={{ marginTop: 24 }} /></div>
        <div className="td-card" aria-hidden="true"><Skeleton width={90} height={12} /><Skeleton width={120} height={120} radius={60} style={{ margin: '16px auto 0' }} /></div>
      </div>
      <div className="td-stats">
        {[0, 1, 2].map((i) => (
          <div key={i} className="td-card td-stat" aria-hidden="true"><Skeleton width={110} height={12} /><Skeleton width={60} height={28} style={{ marginTop: 14 }} /></div>
        ))}
      </div>
    </section>
  );
}

function GoalRing({ value, goalMs }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const ratio = goalMs > 0 ? Math.min(1, value / goalMs) : 0;
  const minutes = Math.floor(value / 60000);
  const goalMinutes = Math.round(goalMs / 60000);
  return (
    <div className="td-ring" role="img" aria-label={`${minutes} of ${goalMinutes} minutes of today's focus goal`}>
      <svg viewBox="0 0 128 128" width="136" height="136" aria-hidden="true">
        <circle cx="64" cy="64" r={radius} className="td-ring__track" />
        {ratio > 0 ? (
          <circle
            cx="64"
            cy="64"
            r={radius}
            className="td-ring__fill"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - ratio)}
            transform="rotate(-90 64 64)"
          />
        ) : null}
      </svg>
      <div className="td-ring__label">
        <strong>{minutes}</strong>
        <span>of {goalMinutes} min</span>
      </div>
    </div>
  );
}

/**
 * Today header block. Two equal-height cards on top (Now, Daily goal) and three
 * equal stat cards below. Every card is filled: nothing is left as dead space.
 */
export default function KpiBar({
  activeTimer,
  todayFocusLiveMs,
  stats,
  loading,
  busy = '',
  goalMinutes = 90,
  suggestion = null,
  onStartSuggestion,
  onPause,
  onResume,
  onStop,
  onInterrupted,
  interruptBusy = false,
  onOpenIssue,
  onOpenSettings,
}) {
  if (loading && !stats) return <Skeletons />;

  const safe = stats || {};
  const health = safe.focusHealth || { level: 'steady', label: 'Steady', count: 0, message: '' };
  const switchCount = Number(safe.contextSwitchesLastHour) || 0;

  const timerState = !activeTimer
    ? 'idle'
    : activeTimer.pomodoroComplete
      ? 'complete'
      : activeTimer.status === 'running'
        ? 'running'
        : 'paused';
  const stateLabel = { idle: 'No timer running', running: 'Focusing', paused: 'Paused', complete: 'Block complete' }[timerState];
  const modeLabel = activeTimer
    ? activeTimer.mode === 'pomodoro'
      ? `Pomodoro ${activeTimer.focusMinutes || 25}/5`
      : 'Stopwatch'
    : '';
  const blockerKeys = (activeTimer?.blockedBy || []).map((b) => b.key);
  const activeBlocked = Boolean(activeTimer?.isBlocked);

  const todayFocus = Number.isFinite(Number(todayFocusLiveMs)) ? Math.max(0, Number(todayFocusLiveMs)) : Number(safe.todayFocusMs) || 0;
  const goalMs = Math.max(15, Number(goalMinutes) || 90) * 60000;
  const remainingMs = Math.max(0, goalMs - todayFocus);
  const completed = Number(safe.todayCompletedSessions ?? safe.todaySessionsCount) || 0;
  const loggedMs = Number(safe.todayLoggedMs) || 0;
  const loggedShare = todayFocus > 0 ? Math.min(100, Math.round((loggedMs / todayFocus) * 100)) : 0;
  const alertCount = Number(safe.blockedAlertsToday) || 0;

  return (
    <section className="td" aria-label="Focus key metrics">
      <div className="td-top">
        <article data-tour="now" className={`td-card td-now is-${timerState}`} aria-live="off">
          <header className="td-card__head">
            <span className="td-card__title">
              <span className={`td-ico td-ico--blue`}><Icon name="timer" size={16} /></span>
              {stateLabel}
              <span className={`kpi-dot kpi-dot--${timerState}`} aria-hidden="true" />
            </span>
            <span className="td-card__aside">{modeLabel || 'Stopwatch or Pomodoro'}</span>
          </header>

          <div className="td-now__body">
            <div className="td-now__left">
              {activeTimer ? (
                <>
                  <div className="td-now__issue">
                    <button
                      type="button"
                      className="kpi-now__key"
                      onClick={() => onOpenIssue && onOpenIssue(activeTimer.issueKey)}
                      title={`Open ${activeTimer.issueKey} in Jira`}
                    >
                      <IssueKey>{activeTimer.issueKey}</IssueKey>
                    </button>
                    <span className="td-now__summary" title={activeTimer.issueSummary || ''}>
                      {truncate(activeTimer.issueSummary || 'Focused work', 52)}
                    </span>
                  </div>
                  <div className="td-now__clock">{formatClock(activeTimer.elapsedMs)}</div>
                  <div className="td-now__meta">
                    {activeTimer.startedAt ? `Started at ${formatTimeOfDay(activeTimer.startedAt)}` : 'Timer running'}
                  </div>
                </>
              ) : (
                <>
                  <div className="td-now__issue td-now__issue--idle">Nothing running</div>
                  <div className="td-now__clock td-now__clock--idle">00:00</div>
                  <div className="td-now__meta">Start an issue to begin timing</div>
                </>
              )}
            </div>

            <div className="td-now__right">
              {activeTimer ? (
                <>
                  {activeBlocked ? (
                    <div className="td-alert" role="status">
                      <Icon name="alert" size={15} />
                      <span>Blocked by {blockerKeys.join(', ')}</span>
                    </div>
                  ) : (
                    <button type="button" className="td-link" onClick={onInterrupted} disabled={interruptBusy}>
                      {interruptBusy ? <Spinner size={12} /> : <Icon name="alert" size={14} />}
                      I was interrupted
                    </button>
                  )}
                  <div className="td-now__actions">
                    {timerState === 'running' ? (
                      <button type="button" className="cp-btn cp-btn--secondary" onClick={onPause} disabled={Boolean(busy)}>
                        {busy === 'pause' ? <Spinner size={13} /> : <Icon name="pause" size={13} />}
                        Pause
                      </button>
                    ) : (
                      <button type="button" className="cp-btn cp-btn--secondary" onClick={onResume} disabled={Boolean(busy)}>
                        {busy === 'resume' ? <Spinner size={13} /> : <Icon name="play" size={12} />}
                        Resume
                      </button>
                    )}
                    <button type="button" className="cp-btn cp-btn--primary" onClick={onStop} disabled={Boolean(busy)}>
                      {busy === 'stop' ? <Spinner size={13} /> : <Icon name="stop" size={12} />}
                      Stop and log
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="td-suggest">
                    <span className="td-suggest__label">Up next</span>
                    {suggestion ? (
                      <span className="td-suggest__issue">
                        <IssueKey>{suggestion.key}</IssueKey>
                        <span title={suggestion.summary}>{truncate(suggestion.summary || '', 40)}</span>
                      </span>
                    ) : (
                      <span className="td-suggest__issue">No issue ready. Create a task to begin.</span>
                    )}
                  </div>
                  <div className="td-now__actions">
                    <button
                      type="button"
                      className="cp-btn cp-btn--primary td-now__wide"
                      onClick={() => suggestion && onStartSuggestion && onStartSuggestion(suggestion)}
                      disabled={!suggestion || Boolean(busy)}
                    >
                      {busy === 'start' ? <Spinner size={13} /> : <Icon name="play" size={12} />}
                      {suggestion ? `Start focus on ${suggestion.key}` : 'Start focus'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </article>

        <article data-tour="goal" className="td-card td-goal">
          <header className="td-card__head">
            <span className="td-card__title">
              <span className="td-ico td-ico--blue"><Icon name="target" size={16} /></span>
              Daily goal
            </span>
            <button type="button" className="td-card__aside td-card__aside--btn" onClick={onOpenSettings}>
              Change
            </button>
          </header>
          <GoalRing value={todayFocus} goalMs={goalMs} />
          <div className="td-goal__foot">
            {remainingMs === 0 ? 'Goal reached today' : `${formatDuration(remainingMs)} left to reach your goal`}
          </div>
        </article>
      </div>

      <div className="td-stats" data-tour="stats">
        <article className="td-card td-stat">
          <div className="td-card__title">
            <span className="td-ico td-ico--amber"><Icon name="shuffle" size={16} /></span>
            Switches, last hour
          </div>
          <div className="td-stat__value">
            <strong>{switchCount}</strong>
            <FocusHealthPill health={health} compact />
          </div>
          <div className="td-stat__sub" title={health.message || ''}>{healthSummary(health)}</div>
        </article>

        <article className="td-card td-stat">
          <div className="td-card__title">
            <span className="td-ico td-ico--red"><Icon name="shieldban" size={16} /></span>
            Blocked starts today
          </div>
          <div className="td-stat__value">
            <strong>{alertCount}</strong>
            <span className="td-stat__unit">{alertCount === 1 ? 'time' : 'times'}</span>
          </div>
          <div className={`td-stat__sub ${activeBlocked ? 'is-alert' : ''}`}>
            {activeBlocked ? `${activeTimer.issueKey} is blocked by ${blockerKeys.join(', ')}` : 'Times you started a blocked issue'}
          </div>
        </article>

        <article className="td-card td-stat">
          <div className="td-card__title">
            <span className="td-ico td-ico--green"><Icon name="logcheck" size={16} /></span>
            Logged to Jira today
          </div>
          <div className="td-stat__value">
            <strong>{formatDuration(loggedMs)}</strong>
            <span className="td-stat__unit">of {formatDuration(todayFocus)}</span>
          </div>
          <div className="td-stat__sub">
            {completed} {completed === 1 ? 'session' : 'sessions'} · {loggedShare}% logged
          </div>
        </article>
      </div>
    </section>
  );
}
