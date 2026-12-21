import React from 'react';
import Icon from './Icons';
import { FocusHealthPill, Skeleton } from './ui';
import { formatClock, formatDuration, healthTone } from '../utils/format';

function healthSummary(health) {
  const count = Number(health?.count) || 0;
  if (count === 0) return 'No switches in the last hour';
  if (count === 1) return '1 switch — focus is holding';
  return `${count} switches — ${String(health?.label || 'Fragmented').toLowerCase()} focus`;
}

function KpiSkeleton() {
  return (
    <section className="ws-kpis" aria-label="Focus key metrics">
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="kpi-card" aria-hidden="true">
          <span className="kpi-card__icon kpi-card__icon--skeleton">
            <Skeleton width={20} height={20} radius={6} />
          </span>
          <div className="kpi-card__body">
            <Skeleton width={92} height={11} />
            <Skeleton width="55%" height={24} style={{ marginTop: 12 }} />
            <Skeleton width="82%" height={11} style={{ marginTop: 10 }} />
          </div>
        </div>
      ))}
    </section>
  );
}

/**
 * KPI bar - four normalized cards sharing the exact same layout:
 *   [colored icon tile]  UPPERCASE LABEL
 *                        Big value
 *                        One short helper line
 *
 * Colour is used only in the icon tile (and the blocked card's alert state),
 * so the row reads calmly and consistently while still signalling state.
 */
export default function KpiBar({ activeTimer, todayFocusLiveMs, stats, loading }) {
  if (loading && !stats) {
    return <KpiSkeleton />;
  }

  const safeStats = stats || {};
  const health = safeStats.focusHealth || { level: 'steady', label: 'Steady', count: 0, message: '' };
  const tone = healthTone(health.level);
  const switchCount = Number(safeStats.contextSwitchesLastHour) || 0;

  /* ------------------------------- Active timer ------------------------------ */
  const timerState = !activeTimer
    ? 'idle'
    : activeTimer.pomodoroComplete
      ? 'complete'
      : activeTimer.status === 'running'
        ? 'running'
        : 'paused';
  const modeLabel = activeTimer
    ? activeTimer.mode === 'pomodoro'
      ? `Pomodoro ${activeTimer.focusMinutes || 25}/5`
      : 'Stopwatch'
    : '';
  let timerIcon = 'clock';
  let timerSub = 'Pick a task to start focusing';
  if (timerState === 'running') {
    timerIcon = 'bolt';
    timerSub = `${formatClock(activeTimer.elapsedMs)} · ${modeLabel}`;
  } else if (timerState === 'paused') {
    timerIcon = 'pause';
    timerSub = `Paused at ${formatClock(activeTimer.elapsedMs)} · ${modeLabel}`;
  } else if (timerState === 'complete') {
    timerIcon = 'check';
    timerSub = `Block complete at ${formatClock(activeTimer.elapsedMs)} · ready to log`;
  }

  /* ------------------------------- Today's focus ------------------------------ */
  // Live total = finalized sessions today + the active timer's live portion today
  // (computed by FocusWorkspace so it never jumps when polling re-syncs).
  const todayFocusLive = Number.isFinite(Number(todayFocusLiveMs))
    ? Math.max(0, Number(todayFocusLiveMs))
    : Number(safeStats.todayFocusMs) || 0;
  // "1 active · 0 sessions · 0m logged" while a timer runs with no finished
  // sessions yet, so the KPI matches the live row in Recent Focus Sessions.
  const completedCount = Number(safeStats.todayCompletedSessions ?? safeStats.todaySessionsCount) || 0;
  const activeCount = Number(safeStats.todayActiveCount) || 0;
  const loggedMs = Number(safeStats.todayLoggedMs) || 0;
  const focusParts = [];
  if (activeCount > 0) {
    focusParts.push(`${activeCount} active`);
  }
  focusParts.push(`${completedCount} session${completedCount === 1 ? '' : 's'}`);
  focusParts.push(`${formatDuration(loggedMs)} logged`);
  const focusSub = focusParts.join(' · ');

  /* ------------------------------ Blocked alerts ------------------------------ */
  const activeBlocked = Boolean(activeTimer?.isBlocked);
  const blockerKeys = (activeTimer?.blockedBy || []).map((blocker) => blocker.key);
  const alertCount = Number(safeStats.blockedAlertsToday) || 0;
  const blockedSub = activeBlocked
    ? `${activeTimer.issueKey} blocked by ${blockerKeys.join(', ')}`
    : 'No blocked issue in focus';

  return (
    <section className="ws-kpis" aria-label="Focus key metrics">
      <article className={`kpi-card kpi-card--timer is-${timerState}`}>
        <span className="kpi-card__icon">
          <Icon name={timerIcon} size={20} />
        </span>
        <div className="kpi-card__body">
          <div className="kpi-card__label">Active Timer</div>
          <div className="kpi-card__value">{activeTimer ? activeTimer.issueKey : 'No timer'}</div>
          <div className="kpi-card__sub" title={activeTimer?.issueSummary || timerSub}>
            {timerSub}
          </div>
        </div>
      </article>

      <article className="kpi-card kpi-card--focus">
        <span className="kpi-card__icon">
          <Icon name="target" size={20} />
        </span>
        <div className="kpi-card__body">
          <div className="kpi-card__label">Today&apos;s Focus</div>
          <div className="kpi-card__value">{formatDuration(todayFocusLive)}</div>
          <div className="kpi-card__sub">{focusSub}</div>
        </div>
      </article>

      <article className={`kpi-card kpi-card--health tone-${tone}`}>
        <span className="kpi-card__icon">
          <Icon name="refresh" size={20} />
        </span>
        <div className="kpi-card__body">
          <div className="kpi-card__label">Context Switches · 60 min</div>
          <div className="kpi-card__value-row">
            <span className="kpi-card__value">{switchCount}</span>
            <FocusHealthPill health={health} compact />
          </div>
          <div className="kpi-card__sub" title={health.message || ''}>
            {healthSummary(health)}
          </div>
        </div>
      </article>

      <article className={`kpi-card kpi-card--blocked ${activeBlocked ? 'is-alert' : ''}`}>
        <span className="kpi-card__icon">
          <Icon name={activeBlocked ? 'alert' : 'shield'} size={20} />
        </span>
        <div className="kpi-card__body">
          <div className="kpi-card__label">Blocked-Time Alerts · Today</div>
          <div className="kpi-card__value">{alertCount}</div>
          <div className="kpi-card__sub" title={blockedSub}>
            {blockedSub}
          </div>
        </div>
      </article>
    </section>
  );
}
