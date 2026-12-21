import React, { useState } from 'react';
import Icon from './Icons';
import { EmptyState, IssueKey, Lozenge, Spinner } from './ui';
import {
  formatDayLabel,
  formatDuration,
  formatHms,
  formatTime12,
  formatTimeOfDay,
  pluralize,
  truncate,
} from '../utils/format';

const COLLAPSED_COUNT = 6;

function AutoStoppedChip({ session }) {
  if (!session.autoStopped) return null;
  return (
    <Lozenge tone="blue" icon="check" title="Jira reported this issue as resolved, so ContextPulse stopped the timer. The time is a draft until you log it.">
      Stopped: issue resolved
    </Lozenge>
  );
}

function WorklogStatus({ session }) {
  const worklog = session.worklog || {};
  if (worklog.status === 'logged') {
    const seconds = Number(worklog.timeSpentSeconds) || Number(session.loggedSeconds) || 0;
    return (
      <Lozenge
        tone="green"
        icon="check"
        title={`Jira worklog ${worklog.worklogId ? `#${worklog.worklogId}` : ''} · logged${worklog.timeSpent ? ` as ${worklog.timeSpent}` : ''}`}
      >
        Logged · {formatDuration(seconds * 1000)}
      </Lozenge>
    );
  }
  if (worklog.status === 'skipped') {
    return <Lozenge tone="neutral">Not logged</Lozenge>;
  }
  return (
    <Lozenge tone="amber" icon="clock" title="Review the draft and log it to Jira">
      Pending worklog
    </Lozenge>
  );
}

/**
 * Recent Focus Sessions.
 *
 * Shows one consistent story with the KPIs and Breakdown chart:
 *  - a live "In progress" row for the currently running/paused timer (with
 *    a ticking HH:MM:SS duration and a quick Stop & Log button), and
 *  - the finalized sessions persisted in @forge/kvs below it, each with its
 *    worklog status (pending sessions can be reviewed/logged or dismissed).
 *
 * Issue keys and titles open the real Jira issue via onOpenIssue (router.open).
 */
export default function RecentSessions({
  onStartFocus,
  startLabel,
  sessions = [],
  activeTimer = null,
  liveElapsedMs = 0,
  now = Date.now(),
  busy = '',
  onLogWorklog,
  onDismissSession,
  onStop,
  onOpenIssue,
}) {
  const [expanded, setExpanded] = useState(false);
  const list = Array.isArray(sessions) ? sessions : [];
  const visible = expanded ? list : list.slice(0, COLLAPSED_COUNT);
  const hiddenCount = list.length - visible.length;
  const totalCount = list.length + (activeTimer ? 1 : 0);
  const liveRunning = activeTimer?.status === 'running';

  const openIssue = (event, issueKey) => {
    if (event) event.stopPropagation();
    if (onOpenIssue) onOpenIssue(issueKey);
  };

  return (
    <section className="cp-card rs" aria-labelledby="rs-title">
      <header className="cp-card__head">
        <div>
          <h2 id="rs-title" className="cp-card__title">
            <Icon name="clock" size={16} />
            Recent Focus Sessions
          </h2>
          <p className="cp-card__desc">
            The active timer appears as a live &ldquo;In progress&rdquo; row; finished sessions are saved in Forge Key-Value
            Store per user with their worklog draft status.
          </p>
        </div>
        {totalCount > 0 ? <span className="cp-count-pill">{totalCount}</span> : null}
      </header>

      {!activeTimer && list.length === 0 ? (
        <EmptyState
          art="sessions"
          title="No focus sessions yet"
          action={
            onStartFocus ? (
              <button type="button" className="cp-btn cp-btn--primary" onClick={onStartFocus}>
                <Icon name="play" size={12} />
                {startLabel || 'Start a focus session'}
              </button>
            ) : null
          }
        >
          Start a timer on any issue. While it runs it shows here as &ldquo;In progress&rdquo;; when you stop, the time is
          saved with a worklog draft you can review.
        </EmptyState>
      ) : (
        <>
          <ul className="rs__list">
            {activeTimer ? (
              <li className="rs-row rs-row--live" data-testid="live-session-row">
                <div className="rs-row__main">
                  <div className="rs-row__top">
                    <button
                      type="button"
                      className="tq-keybtn"
                      onClick={(event) => openIssue(event, activeTimer.issueKey)}
                      title={`Open ${activeTimer.issueKey} in Jira`}
                      aria-label={`Open ${activeTimer.issueKey} in Jira`}
                    >
                      <IssueKey>{activeTimer.issueKey}</IssueKey>
                    </button>
                    <button
                      type="button"
                      className="rs-row__summary rs-titlebtn"
                      onClick={(event) => openIssue(event, activeTimer.issueKey)}
                      title={`${activeTimer.issueSummary || ''} — open ${activeTimer.issueKey} in Jira`}
                    >
                      {truncate(activeTimer.issueSummary || 'Focused work', 68)}
                    </button>
                    <Lozenge tone={liveRunning ? 'blue' : 'amber'} icon={liveRunning ? 'bolt' : 'pause'}>
                      {liveRunning ? 'In progress' : activeTimer.pomodoroComplete ? 'Block complete' : 'Paused'}
                    </Lozenge>
                  </div>
                  <div className="rs-row__meta">
                    <span className="rs-row__when">
                      Today · started {formatTime12(activeTimer.startedAt) || formatTimeOfDay(activeTimer.startedAt)}
                    </span>
                    <span className="rs-row__mode">
                      <Icon name={activeTimer.mode === 'pomodoro' ? 'target' : 'clock'} size={12} />
                      {activeTimer.mode === 'pomodoro' ? `Pomodoro ${activeTimer.focusMinutes || 25}/5` : 'Stopwatch'}
                    </span>
                    {activeTimer.isBlocked ? (
                      <Lozenge tone="red" icon="alert">
                        Blocked by {(activeTimer.blockedBy || []).map((blocker) => blocker.key).join(', ')}
                      </Lozenge>
                    ) : null}
                  </div>
                </div>
                <div className="rs-row__side">
                  <div className={`rs-row__duration rs-row__duration--live ${liveRunning ? 'is-running' : ''}`}>
                    {formatHms(liveElapsedMs)}
                  </div>
                  <div className="rs-row__actions">
                    <button
                      type="button"
                      className="cp-btn cp-btn--primary cp-btn--sm"
                      onClick={() => onStop && onStop()}
                      disabled={Boolean(busy)}
                      title="Stop the timer and review the generated worklog draft"
                    >
                      {busy === 'stop' ? <Spinner size={12} /> : <Icon name="stop" size={12} />}
                      Stop &amp; Log
                    </button>
                  </div>
                </div>
              </li>
            ) : null}

            {visible.map((session) => {
              const pending = (session.worklog?.status || 'pending') === 'pending';
              return (
                <li key={session.id} className={`rs-row ${pending ? 'is-pending' : ''}`}>
                  <div className="rs-row__main">
                    <div className="rs-row__top">
                      <button
                        type="button"
                        className="tq-keybtn"
                        onClick={(event) => openIssue(event, session.issueKey)}
                        title={`Open ${session.issueKey} in Jira`}
                        aria-label={`Open ${session.issueKey} in Jira`}
                      >
                        <IssueKey>{session.issueKey}</IssueKey>
                      </button>
                      <button
                        type="button"
                        className="rs-row__summary rs-titlebtn"
                        onClick={(event) => openIssue(event, session.issueKey)}
                        title={`${session.issueSummary || ''} — open ${session.issueKey} in Jira`}
                      >
                        {truncate(session.issueSummary || 'Focused work', 68)}
                      </button>
                      <AutoStoppedChip session={session} />
                      <WorklogStatus session={session} />
                    </div>
                    <div className="rs-row__meta">
                      <span className="rs-row__when">
                        {formatDayLabel(session.endedAt, now)} · {formatTimeOfDay(session.startedAt)}–
                        {formatTimeOfDay(session.endedAt)}
                      </span>
                      <span className="rs-row__mode">
                        <Icon name={session.mode === 'pomodoro' ? 'target' : 'clock'} size={12} />
                        {session.mode === 'pomodoro' ? `Pomodoro ${session.focusMinutes || 25}/5` : 'Stopwatch'}
                      </span>
                      {(Number(session.switchesInLastHour) || 0) >= 2 ? (
                        <Lozenge
                          tone="amber"
                          icon="refresh"
                          title="Context switches in the 60 minutes before this session ended"
                        >
                          {pluralize(Number(session.switchesInLastHour), 'switch', 'switches')}/hr
                        </Lozenge>
                      ) : null}
                      {session.wasBlocked ? (
                        <Lozenge
                          tone="red"
                          icon="alert"
                          title={`Started while blocked by ${(session.blockedBy || []).map((blocker) => blocker.key).join(', ')}`}
                        >
                          Started blocked
                        </Lozenge>
                      ) : null}
                      {session.worklog?.status === 'logged' && session.worklog.worklogId ? (
                        <span className="rs-row__id">Worklog #{session.worklog.worklogId}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="rs-row__side">
                    <div className="rs-row__duration" title={`Actual elapsed time: ${formatDuration(session.durationMs)}`}>
                      {formatDuration(session.durationMs)}
                    </div>
                    {pending ? (
                      <div className="rs-row__actions">
                        <button
                          type="button"
                          className="cp-btn cp-btn--primary cp-btn--sm"
                          onClick={() => onLogWorklog && onLogWorklog(session)}
                          disabled={busy === 'syncWorklog'}
                        >
                          <Icon name="check" size={13} strokeWidth={2} />
                          Log worklog
                        </button>
                        <button
                          type="button"
                          className="cp-btn cp-btn--subtle cp-btn--sm"
                          onClick={() => onDismissSession && onDismissSession(session)}
                          disabled={Boolean(busy)}
                        >
                          {busy === 'dismissSession' ? <Spinner size={12} /> : null}
                          Dismiss
                        </button>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>

          {list.length === 0 && activeTimer ? (
            <p className="rs__hint">
              Finished sessions will appear here with their worklog draft as soon as you stop the timer and log it.
            </p>
          ) : null}

          {list.length > COLLAPSED_COUNT ? (
            <div className="rs__more">
              <button type="button" className="cp-btn cp-btn--subtle cp-btn--sm" onClick={() => setExpanded((prev) => !prev)}>
                <Icon name={expanded ? 'collapse' : 'expand'} size={13} />
                {expanded ? 'Show fewer sessions' : `Show all ${list.length} sessions (${hiddenCount} more)`}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
