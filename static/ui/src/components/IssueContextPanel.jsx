import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { callResolver, getTimeZone } from '../api';
import { useFocusEngine } from '../hooks/useFocusEngine';
import { useToasts } from '../hooks/useToasts';
import { onAppEvent, showJiraFlag } from '../utils/bridge';
import {
  extractErrorMessage,
  formatClock,
  formatDuration,
  formatRelative,
  pluralize,
  statusLozengeTone,
  truncate,
} from '../utils/format';
import { openExternalLink } from '../utils/navigation';
import { openContextPulseCoach } from '../utils/rovo';
import Icon from './Icons';
import Logo from './Logo';
import Toasts from './Toasts';
import WorklogDraftForm from './WorklogDraftForm';
import { ErrorBanner, FocusHealthPill, IssueKey, Lozenge, Skeleton, Spinner } from './ui';

/**
 * IssueContextPanel - rendered inside the Jira Issue Context panel
 * (jira:issueContext "issue-focus-context") on every issue view.
 *
 * It shares the exact same @forge/kvs timer state as the Focus Workspace.
 * Because it lives in a separate iframe on a separate page, it stays in sync
 * via lightweight polling + refresh on tab focus + the Forge events bus
 * (relayed by the optional global background script).
 */
export default function IssueContextPanel({ context }) {
  const issueKey = context?.extension?.issue?.key || '';
  const timeZone = useMemo(() => getTimeZone(context?.timezone), [context]);
  const { toasts, notify, dismiss } = useToasts();
  const engine = useFocusEngine({ timeZone, notify, source: 'issue-context' });

  const {
    activeTimer,
    liveElapsedMs,
    now,
    busy,
    loading: engineLoading,
    dashboard,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    syncWorklog,
    dismissSession,
  } = engine;

  const [focus, setFocus] = useState({ data: null, loading: true, error: null });
  const [mode, setMode] = useState('stopwatch');
  const [confirming, setConfirming] = useState(null);
  const [draftSession, setDraftSession] = useState(null);
  const [coachNote, setCoachNote] = useState('');

  const loadIssue = useCallback(
    async ({ silent = false } = {}) => {
      if (!issueKey) {
        setFocus({ data: null, loading: false, error: 'Jira did not provide an issue key for this panel.' });
        return;
      }
      setFocus((prev) => ({ ...prev, loading: !prev.data && !silent, error: null }));
      try {
        const data = await callResolver('getIssueFocus', { issueKey });
        setFocus({ data, loading: false, error: null });
      } catch (err) {
        setFocus((prev) => ({
          ...prev,
          loading: false,
          error: extractErrorMessage(err, 'Could not load the ContextPulse panel for this issue.'),
        }));
      }
    },
    [issueKey],
  );

  useEffect(() => {
    loadIssue();
  }, [loadIssue]);

  // Refresh issue context when the issue changes in Jira, when the panel's tab
  // regains focus, or when another ContextPulse module announces a change.
  useEffect(() => {
    return onAppEvent('JIRA_ISSUE_CHANGED', (payload) => {
      if (!payload || !payload.issueId || !focus.data?.issue?.id || String(payload.issueId) === String(focus.data.issue.id)) {
        loadIssue({ silent: true });
      }
    });
  }, [focus.data?.issue?.id, loadIssue]);

  useEffect(() => {
    const onWake = () => {
      if (document.visibilityState === 'visible') loadIssue({ silent: true });
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [loadIssue]);

  useEffect(() => {
    return onAppEvent('contextpulse:sync', (payload) => {
      if (payload && payload.from === 'issue-context') return;
      loadIssue({ silent: true });
    });
  }, [loadIssue]);

  const issue = focus.data?.issue || null;
  const isThisActive = Boolean(activeTimer && issueKey && activeTimer.issueKey === issueKey);
  const otherActive = activeTimer && !isThisActive ? activeTimer : null;
  const health = dashboard?.stats?.focusHealth || focus.data?.stats?.focusHealth || null;
  const blockedBy = issue?.blockedBy || [];
  const isBlocked = Boolean(issue && issue.isBlocked);

  const notifyStartResult = useCallback(
    (res) => {
      if (!res || res.ok === false) {
        notify(res?.error || 'Could not start the timer.', { tone: 'error', title: 'Timer not started' });
        return;
      }
      if (res.unchanged) {
        notify(`${issueKey} is already your active focus.`, { tone: 'info' });
      } else if (res.resumed) {
        notify(`Resumed your ${res.timer.mode} timer on ${issueKey}.`, { tone: 'success' });
      } else {
        notify(
          `${res.timer.mode === 'pomodoro' ? 'Pomodoro (25 min)' : 'Stopwatch'} started on ${issueKey}.`,
          { tone: 'success', title: 'Focus started' },
        );
      }
      if (res.savedSession) {
        notify(
          `${res.savedSession.issueKey} (${formatDuration(res.savedSession.durationMs)}) was saved as a draft worklog. Review and log it from Recent Focus Sessions in the Focus Workspace.`,
          { tone: 'info', title: `Switched from ${res.savedSession.issueKey}`, duration: 6500 },
        );
      }
      if (res.isBlocked) {
        const blockers = (res.blockedBy || [])
          .map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`)
          .join(', ');
        notify(`${issueKey} is blocked by ${blockers}. Consider unblocking before deep work.`, {
          tone: 'warning',
          title: 'Blocked issue in focus',
          duration: 7000,
        });
        showJiraFlag({
          id: `cp-blocked-${res.timer.id}`,
          title: 'Blocked issue in focus',
          description: `${issueKey} is blocked by ${blockers}.`,
          type: 'warning',
        });
      }
      if (res.contextSwitch && res.switchesLastHour >= 2) {
        notify(
          `${pluralize(res.switchesLastHour, 'context switch', 'context switches')} in the last hour - Focus Health: ${res.focusHealth.label}.`,
          { tone: 'warning', title: 'Context switching detected', duration: 6500 },
        );
      }
    },
    [issueKey, notify],
  );

  const startOrSwitch = useCallback(async () => {
    if (!issueKey || busy) return;
    setConfirming(null);
    const res = await startTimer({ issueKey, mode, focusMinutes: 25 });
    notifyStartResult(res);
    loadIssue({ silent: true });
  }, [busy, issueKey, loadIssue, mode, notifyStartResult, startTimer]);

  const handlePause = useCallback(async () => {
    const res = await pauseTimer();
    if (res && res.ok) notify(`Timer paused on ${issueKey}.`, { tone: 'info' });
    else notify(res?.error || 'Could not pause the timer.', { tone: 'error' });
  }, [issueKey, notify, pauseTimer]);

  const handleResume = useCallback(async () => {
    const res = await resumeTimer();
    if (res && res.ok && res.timer) {
      if (res.timer.isOvertime) {
        notify(`Continuing ${res.timer.issueKey} as overtime - stop and log whenever you are ready.`, {
          tone: 'info',
          title: 'Overtime',
        });
      } else {
        notify(`Resumed your ${res.timer.mode} timer on ${res.timer.issueKey}.`, { tone: 'success' });
      }
    } else {
      notify(res?.error || 'Could not resume the timer.', { tone: 'error' });
    }
  }, [notify, resumeTimer]);

  const handleStop = useCallback(async () => {
    const res = await stopTimer();
    if (!res || res.ok === false) {
      notify(res?.error || 'Could not stop the timer.', { tone: 'error' });
      return;
    }
    if (res.session) {
      setDraftSession(res.session);
    } else if (res.shortSession) {
      notify('Timer stopped - sessions shorter than one second are not saved.', { tone: 'info' });
    } else if (res.alreadyStopped) {
      notify('There is no active timer to stop.', { tone: 'info' });
    }
    loadIssue({ silent: true });
  }, [loadIssue, notify, stopTimer]);

  const handleSubmitWorklog = useCallback(
    async ({ sessionId, comment, timeSpentSeconds }) => {
      const res = await syncWorklog({ sessionId, comment, timeSpentSeconds });
      if (res && res.ok) {
        const session = res.session || {};
        const seconds =
          Number(res.worklog?.timeSpentSeconds) || Number(session.worklog?.timeSpentSeconds) || timeSpentSeconds || 60;
        const key = res.worklog?.issueKey || session.issueKey || issueKey;
        notify(
          `Logged ${formatDuration(seconds * 1000)} to ${key}${res.worklog?.id ? ` (worklog #${res.worklog.id})` : ''}. Open the issue's Work log tab to see it.`,
          { tone: 'success', title: 'Worklog logged to Jira', duration: 7000 },
        );
        showJiraFlag({
          id: `cp-worklog-${sessionId}`,
          title: 'Worklog logged to Jira',
          description: `${formatDuration(seconds * 1000)} added to ${key}.`,
          type: 'success',
        });
        setDraftSession(null);
        loadIssue({ silent: true });
        return { ok: true };
      }
      return { ok: false, error: res?.error || 'Could not log the worklog to Jira.' };
    },
    [issueKey, loadIssue, notify, syncWorklog],
  );

  const handleSkip = useCallback(
    async (sessionId) => {
      const res = await dismissSession(sessionId);
      if (res && res.ok) {
        notify(res.note || 'Session kept in your history, but not logged to Jira.', { tone: 'info' });
        setDraftSession(null);
        loadIssue({ silent: true });
        return { ok: true };
      }
      return { ok: false, error: res?.error || 'Could not skip this session.' };
    },
    [dismissSession, loadIssue, notify],
  );

  const handleCoach = useCallback(async () => {
    const res = await openContextPulseCoach(
      `Give me a context brief for ${issueKey}: is it blocked, what is the latest context, and what worklog draft do you suggest?`,
    );
    if (res.ok) {
      setCoachNote('');
      return;
    }
    setCoachNote(res.reason);
    notify(res.reason, { tone: 'warning', title: 'Rovo Coach unavailable here', duration: 9000 });
  }, [issueKey, notify]);

  /* -------------------------------- Loading -------------------------------- */
  if (!issue && (focus.loading || engineLoading) && !focus.error) {
    return (
      <div className="ic-root">
        <div className="ic-card">
          <div className="ic-head">
            <span className="ic-brand">
              <span className="ic-brand__mark">
                <Logo size={20} />
              </span>
              <span className="ic-brand__name">ContextPulse</span>
            </span>
            <Skeleton width={86} height={22} radius={12} />
          </div>
          <Skeleton width="55%" height={16} style={{ marginTop: 12 }} />
          <Skeleton width="85%" height={12} style={{ marginTop: 10 }} />
          <Skeleton width="100%" height={46} radius={6} style={{ marginTop: 14 }} />
          <Skeleton width="100%" height={96} radius={8} style={{ marginTop: 14 }} />
        </div>
      </div>
    );
  }

  if (!issue) {
    return (
      <div className="ic-root">
        <div className="ic-card">
          <ErrorBanner
            title="ContextPulse Focus"
            message={focus.error || 'Could not load this issue.'}
            onRetry={() => loadIssue()}
            retryLabel="Retry"
          />
        </div>
        <Toasts toasts={toasts} onDismiss={dismiss} />
      </div>
    );
  }

  const pct = activeTimer && activeTimer.targetMs ? Math.min(100, Math.round((liveElapsedMs / activeTimer.targetMs) * 100)) : 0;
  const working = Boolean(busy);
  const starting = busy === `start:${issueKey}`;

  const renderConfirm = () => (
    <div className="ic-confirm" role="alertdialog" aria-label="Confirm focusing on a blocked issue">
      <p>
        <strong>This issue is blocked</strong> by{' '}
        {blockedBy.map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`).join(', ')}. Starting now
        may burn focus time on work you cannot finish yet.
      </p>
      <div className="ic-confirm__actions">
        <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => setConfirming(null)} disabled={working}>
          Cancel
        </button>
        <button type="button" className="cp-btn cp-btn--danger cp-btn--sm" onClick={startOrSwitch} disabled={working}>
          {starting ? <Spinner size={12} /> : <Icon name="play" size={11} />}
          Start anyway
        </button>
      </div>
    </div>
  );

  const renderModeToggle = () => (
    <div className="ic-modes" role="group" aria-label="Timer mode">
      <button
        type="button"
        className={`ic-mode ${mode === 'stopwatch' ? 'is-active' : ''}`}
        onClick={() => {
          setMode('stopwatch');
          setConfirming(null);
        }}
        aria-pressed={mode === 'stopwatch'}
        disabled={working}
      >
        <Icon name="clock" size={13} />
        Stopwatch
      </button>
      <button
        type="button"
        className={`ic-mode ${mode === 'pomodoro' ? 'is-active' : ''}`}
        onClick={() => {
          setMode('pomodoro');
          setConfirming(null);
        }}
        aria-pressed={mode === 'pomodoro'}
        disabled={working}
      >
        <Icon name="target" size={13} />
        Pomodoro 25/5
      </button>
    </div>
  );

  return (
    <div className="ic-root">
      <div className="ic-card">
        <header className="ic-head">
          <span className="ic-brand">
            <span className="ic-brand__mark">
              <Logo size={20} />
            </span>
            <span className="ic-brand__name">ContextPulse</span>
          </span>
          {health ? <FocusHealthPill health={health} compact /> : null}
        </header>

        <div className="ic-issue">
          <div className="ic-issue__row">
            <Lozenge tone={statusLozengeTone(issue.status.categoryKey)}>{issue.status.name}</Lozenge>
            <span className="ic-issue__meta">
              {issue.issueType} · {issue.priority.name} priority
              {issue.assignee ? ` · ${issue.assignee.displayName}` : ''}
            </span>
          </div>

          <div className={`ic-blocker ${isBlocked ? 'is-blocked' : 'is-clear'}`} role="status">
            <span className="ic-blocker__icon">
              <Icon name={isBlocked ? 'alert' : 'shield'} size={15} strokeWidth={2} />
            </span>
            <div className="ic-blocker__text">
              {isBlocked ? (
                <>
                  <strong>Blocked by {blockedBy.map((blocker) => blocker.key).join(', ')}</strong>
                  <span>
                    {blockedBy.map((blocker) => `${blocker.key}: ${blocker.status?.name || 'Unresolved'}`).join(' · ')} — clear
                    the blocker before deep work.
                  </span>
                </>
              ) : (
                <>
                  <strong>Clear to focus</strong>
                  <span>No unresolved &ldquo;is blocked by&rdquo; links on this issue.</span>
                </>
              )}
            </div>
          </div>

          {issue.latestComment ? (
            <div className="ic-comment">
              <div className="ic-comment__head">
                <Icon name="list" size={12} />
                <span>
                  Latest context · {issue.latestComment.author}
                  {issue.latestComment.created ? ` · ${formatRelative(Date.parse(issue.latestComment.created), now)}` : ''}
                </span>
              </div>
              <p className="ic-comment__body">&ldquo;{truncate(issue.latestComment.body, 180)}&rdquo;</p>
            </div>
          ) : null}

          {(issue.linkedPages?.length || issue.externalLinks?.length) ? (
            <div className="ic-links">
              <div className="ic-comment__head">
                <Icon name="external" size={12} />
                <span>
                  {issue.linkedPages?.length
                    ? `Linked Confluence ${issue.linkedPages.length === 1 ? 'page' : 'pages'}`
                    : 'Linked resources'}
                </span>
              </div>
              <ul>
                {[...(issue.linkedPages || []), ...(issue.externalLinks || [])].slice(0, 5).map((link) => (
                  <li key={link.id || link.url}>
                    <button type="button" className="ic-links__item" onClick={() => openExternalLink(link.url)} title={link.url}>
                      <span>{truncate(link.title || link.url, 64)}</span>
                      <Icon name="external" size={11} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {focus.error ? (
          <div className="ic-stale" role="status">
            <Icon name="alert" size={13} />
            <span>Showing the last loaded context — refresh issue context failed: {truncate(focus.error, 110)}</span>
          </div>
        ) : null}

        {draftSession ? (
          <section className="ic-timer ic-timer--draft" aria-label="Review worklog draft">
            <div className="ic-section-title">
              <Icon name="sparkle" size={14} />
              Review worklog draft
            </div>
            <WorklogDraftForm
              session={draftSession}
              variant="inline"
              busy={busy === 'syncWorklog' || busy === 'dismissSession'}
              onSubmit={handleSubmitWorklog}
              onSkip={handleSkip}
            />
          </section>
        ) : (
          <section className="ic-timer" aria-label="Synced focus timer">
            {isThisActive ? (
              <>
                <div className="ic-active-head">
                  <span className="ic-live">
                    <span className={`ic-live__dot ${activeTimer.status === 'running' ? 'is-running' : ''}`} />
                    {activeTimer.pomodoroComplete
                      ? 'Block complete on this issue'
                      : activeTimer.status === 'running'
                        ? 'Focusing on this issue'
                        : 'Paused on this issue'}
                  </span>
                  <span className={`ft-mode ${activeTimer.mode === 'pomodoro' ? 'ft-mode--pomodoro' : ''}`}>
                    {activeTimer.mode === 'pomodoro' ? `Pomodoro ${activeTimer.focusMinutes || 25}/5` : 'Stopwatch'}
                  </span>
                </div>

                {isBlocked ? (
                  <div className="ft-blocker" role="alert">
                    <Icon name="alert" size={14} />
                    <span>
                      <strong>Blocked</strong> by {blockedBy[0]?.key}
                      {blockedBy[0]?.status?.name ? ` (${blockedBy[0].status.name})` : ''}
                      {blockedBy.length > 1 ? ` +${blockedBy.length - 1} more` : ''}
                    </span>
                  </div>
                ) : null}

                {activeTimer.pomodoroComplete ? (
                  <div className="ic-complete" role="status">
                    <Icon name="check" size={14} strokeWidth={2.2} />
                    <span>Focus block complete! Take a 5-minute break, then log the block.</span>
                  </div>
                ) : null}

                <div className="ic-clock-row">
                  <div className={`ic-clock ${activeTimer.status === 'running' ? 'is-running' : ''}`}>
                    {formatClock(liveElapsedMs)}
                  </div>
                  <div className="ic-clock-side">
                    {activeTimer.mode === 'pomodoro' && activeTimer.targetMs ? (
                      <div
                        className={`ft-progress ${activeTimer.pomodoroComplete ? 'is-complete' : ''} ${activeTimer.isOvertime ? 'is-overtime' : ''}`}
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct}
                        aria-label="Pomodoro block progress"
                      >
                        <span className="ft-progress__fill" style={{ width: `${pct}%` }} />
                      </div>
                    ) : null}
                    <span className="ic-clock-hint">
                      {activeTimer.isOvertime
                        ? 'Overtime'
                        : activeTimer.pomodoroComplete
                          ? `${activeTimer.focusMinutes || 25} min block complete`
                          : activeTimer.status === 'running'
                            ? 'Live · synced via Forge KVS'
                            : 'Resume when ready'}
                    </span>
                  </div>
                </div>

                <div className="ic-controls">
                  {activeTimer.pomodoroComplete ? (
                    <>
                      <button type="button" className="cp-btn cp-btn--primary ic-btn-grow" onClick={handleStop} disabled={working}>
                        {busy === 'stop' ? <Spinner size={14} /> : <Icon name="check" size={14} strokeWidth={2} />}
                        Stop &amp; Log {activeTimer.focusMinutes || 25}m
                      </button>
                      <button type="button" className="cp-btn cp-btn--secondary" onClick={handleResume} disabled={working}>
                        <Icon name="play" size={12} />
                        Keep going
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`cp-btn ic-btn-grow ${activeTimer.status === 'running' ? 'cp-btn--secondary' : 'cp-btn--primary'}`}
                        onClick={activeTimer.status === 'running' ? handlePause : handleResume}
                        disabled={working}
                      >
                        {busy === 'pause' || busy === 'resume' ? (
                          <Spinner size={14} />
                        ) : (
                          <Icon name={activeTimer.status === 'running' ? 'pause' : 'play'} size={activeTimer.status === 'running' ? 14 : 12} />
                        )}
                        {activeTimer.status === 'running' ? 'Pause' : 'Resume'}
                      </button>
                      <button type="button" className="cp-btn cp-btn--secondary" onClick={handleStop} disabled={working}>
                        {busy === 'stop' ? <Spinner size={14} /> : <Icon name="stop" size={13} />}
                        Stop &amp; Draft
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : otherActive ? (
              <>
                <div className="ic-other">
                  <div className="ic-other__label">
                    <Icon name="clock" size={13} />
                    Another issue is currently in focus
                  </div>
                  <div className="ic-other__row">
                    <IssueKey>{otherActive.issueKey}</IssueKey>
                    <span className="ic-other__summary">{truncate(otherActive.issueSummary || '', 52)}</span>
                  </div>
                  <div className="ic-other__timer">
                    <strong>{formatClock(otherActive.elapsedMs)}</strong>
                    <span>
                      {otherActive.pomodoroComplete
                        ? 'block complete'
                        : otherActive.status === 'running'
                          ? 'running'
                          : 'paused'}
                    </span>
                  </div>
                </div>
                {renderModeToggle()}
                {isBlocked && confirming === 'switch' ? (
                  renderConfirm()
                ) : (
                  <button
                    type="button"
                    className="cp-btn cp-btn--primary ic-btn-grow"
                    onClick={() => (isBlocked ? setConfirming('switch') : startOrSwitch())}
                    disabled={working}
                  >
                    {starting ? <Spinner size={14} /> : <Icon name="bolt" size={14} />}
                    {starting ? 'Switching…' : 'Switch Timer Here'}
                  </button>
                )}
                <p className="ic-note">
                  Switching saves the current timer on {otherActive.issueKey} as a draft worklog - nothing is logged
                  automatically.
                </p>
              </>
            ) : (
              <>
                <div className="ic-idle-title">No timer running — focus on {issueKey}</div>
                {renderModeToggle()}
                {isBlocked && confirming === 'start' ? (
                  renderConfirm()
                ) : (
                  <button
                    type="button"
                    className="cp-btn cp-btn--primary ic-btn-grow"
                    onClick={() => (isBlocked ? setConfirming('start') : startOrSwitch())}
                    disabled={working}
                  >
                    {starting ? <Spinner size={14} /> : <Icon name="play" size={12} />}
                    {starting ? 'Starting…' : 'Start Focus Timer'}
                  </button>
                )}
              </>
            )}
          </section>
        )}

        {issue.worklogDraft ? (
          <details className="ic-draft">
            <summary>
              <span className="ic-draft__label">
                <Icon name="sparkle" size={13} />
                Smart worklog draft preview
              </span>
              <Icon name="expand" size={12} className="ic-draft__chev" />
            </summary>
            <p>{issue.worklogDraft}</p>
            <span className="ic-draft__note">
              Generated from this issue&apos;s live status, newest comment and unresolved blockers. You can edit it before
              logging.
            </span>
          </details>
        ) : null}

        <footer className="ic-foot">
          <button type="button" className="cp-btn cp-btn--secondary ic-coach-btn" onClick={handleCoach}>
            <Icon name="sparkle" size={14} />
            Ask ContextPulse Coach
          </button>
          {coachNote ? (
            <p className="ic-coach-note" role="status">
              {coachNote}
            </p>
          ) : null}
        </footer>
      </div>

      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
