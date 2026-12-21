import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { callResolver, getTimeZone } from '../api';
import { useAssignedTasks } from '../hooks/useAssignedTasks';
import { useFocusEngine } from '../hooks/useFocusEngine';
import { useToasts } from '../hooks/useToasts';
import { showJiraFlag } from '../utils/bridge';
import { extractErrorMessage, formatDuration, liveActiveTodayMs, pluralize, truncate } from '../utils/format';
import { DEFAULT_COACH_PROMPT, openContextPulseCoach } from '../utils/rovo';
import { openJiraIssue } from '../utils/navigation';
import BlockerConfirmDialog from './BlockerConfirmDialog';
import CreateTaskModal from './CreateTaskModal';
import FloatingTimer from './FloatingTimer';
import FocusBreakdownChart from './FocusBreakdownChart';
import FocusInsights from './FocusInsights';
import Icon from './Icons';
import KpiBar from './KpiBar';
import RecentSessions from './RecentSessions';
import TaskQueue from './TaskQueue';
import Toasts from './Toasts';
import WorklogDraftModal from './WorklogDraftModal';
import { ErrorBanner, FocusHealthPill, InfoBanner, Spinner } from './ui';

/**
 * Focus Workspace - the Jira Global Page (jira:globalPage "focus-workspace-page").
 * Houses the KPI bar, Active Task Queue, draggable Floating Timer HUD, daily
 * breakdown chart, recent sessions log, Focus Insights and the Rovo Coach
 * launcher. All state comes from @forge/kvs via resolvers, kept fresh by
 * polling + the optional global background script event relay.
 */
export default function FocusWorkspace({ context }) {
  const timeZone = useMemo(() => getTimeZone(context?.timezone), [context]);
  const { toasts, notify, dismiss } = useToasts();
  const engine = useFocusEngine({ timeZone, notify, source: 'workspace' });
  const taskState = useAssignedTasks();
  const { reload: reloadTasks } = taskState;

  const {
    dashboard,
    activeTimer,
    liveElapsedMs,
    now,
    loading,
    error,
    busy,
    refreshDashboard,
    setPollingPaused,
    startTimer,
    pauseTimer,
    resumeTimer,
    stopTimer,
    syncWorklog,
    dismissSession,
  } = engine;

  const [filter, setFilter] = useState('all');
  const [draftSession, setDraftSession] = useState(null);
  const [blockerPrompt, setBlockerPrompt] = useState(null);
  const [coachNote, setCoachNote] = useState('');
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createOptions, setCreateOptions] = useState(null);
  const [createOptionsLoading, setCreateOptionsLoading] = useState(false);
  const [createOptionsError, setCreateOptionsError] = useState(null);

  const localStartIdRef = useRef(null);
  const seenTimerIdRef = useRef(null);

  const tasks = taskState.tasks;
  const stats = dashboard?.stats || null;

  // Live "today" figures shared by the KPI card, the Task Queue table and the
  // Breakdown chart: finalized sessions today + the active timer's live portion.
  const dayStartMs = Number(stats?.dayStartMs) || 0;
  const activeTodayMsLive = liveActiveTodayMs(activeTimer, liveElapsedMs, dayStartMs, now);
  const todayFocusLiveMs = stats ? (Number(stats.todayFinalizedFocusMs) || 0) + activeTodayMsLive : 0;

  /* Warn when a blocked timer appears from elsewhere (another tab, Rovo action). */
  useEffect(() => {
    const id = activeTimer?.id || null;
    if (id && seenTimerIdRef.current !== id) {
      seenTimerIdRef.current = id;
      if (activeTimer.isBlocked && localStartIdRef.current !== id) {
        const blockers = (activeTimer.blockedBy || [])
          .map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`)
          .join(', ');
        notify(`${activeTimer.issueKey} was started while blocked by ${blockers}.`, {
          tone: 'warning',
          title: 'Blocked issue in focus',
          duration: 7000,
        });
      }
    }
    if (!id) {
      seenTimerIdRef.current = null;
    }
  }, [activeTimer, notify]);

  /* ------------------------------ Start / switch ----------------------------- */
  const doStart = useCallback(
    async (issue, options = {}) => {
      if (!issue) return { ok: false };
      const mode = options.mode === 'pomodoro' ? 'pomodoro' : 'stopwatch';
      const focusMinutes = options.focusMinutes || 25;
      const res = await startTimer({ issueKey: issue.key, mode, focusMinutes });
      if (!res || res.ok === false) {
        notify(res?.error || 'Could not start the timer.', { tone: 'error', title: 'Timer not started' });
        return res || { ok: false };
      }
      localStartIdRef.current = res.timer.id;

      if (res.unchanged) {
        notify(`${issue.key} is already your active focus.`, { tone: 'info' });
      } else if (res.resumed) {
        notify(`Resumed your ${res.timer.mode} timer on ${issue.key}.`, { tone: 'success' });
      } else {
        notify(
          `${res.timer.mode === 'pomodoro' ? `Pomodoro (${focusMinutes} min)` : 'Stopwatch'} started on ${issue.key}.`,
          { tone: 'success', title: 'Focus started' },
        );
      }

      if (res.savedSession) {
        notify(
          `${res.savedSession.issueKey} (${formatDuration(res.savedSession.durationMs)}) was saved as a draft worklog - it is waiting under Recent Focus Sessions.`,
          { tone: 'info', title: `Switched from ${res.savedSession.issueKey}`, duration: 6500 },
        );
      }

      if (res.isBlocked) {
        const blockers = (res.blockedBy || [])
          .map((blocker) => `${blocker.key} (${blocker.status?.name || 'Unresolved'})`)
          .join(', ');
        notify(`${issue.key} is blocked by ${blockers}. Consider unblocking before deep work.`, {
          tone: 'warning',
          title: 'Blocked issue in focus',
          duration: 7000,
        });
        showJiraFlag({
          id: `cp-blocked-${res.timer.id}`,
          title: 'Blocked issue in focus',
          description: `${issue.key} is blocked by ${blockers}.`,
          type: 'warning',
        });
      }

      if (res.contextSwitch && res.switchesLastHour >= 2) {
        notify(
          `${pluralize(res.switchesLastHour, 'context switch', 'context switches')} in the last hour (${res.contextSwitch.fromKey} -> ${res.contextSwitch.toKey}) - Focus Health: ${res.focusHealth.label}.`,
          { tone: 'warning', title: 'Context switching detected', duration: 6500 },
        );
      }

      return res;
    },
    [notify, startTimer],
  );

  const handleFocus = useCallback(
    async (issue) => {
      if (!issue || busy) return;
      if (activeTimer && activeTimer.issueKey === issue.key) {
        if (activeTimer.status === 'paused') {
          const res = await resumeTimer();
          if (res && res.ok) notify(`Resumed your timer on ${issue.key}.`, { tone: 'success' });
          else notify(res?.error || 'Could not resume the timer.', { tone: 'error' });
        }
        return;
      }
      if (issue.isBlocked) {
        // Suggest the best unblocked alternative that is not this issue or the
        // issue that already has the active timer.
        const suggestion =
          tasks.find(
            (task) => !task.isBlocked && task.key !== issue.key && (!activeTimer || task.key !== activeTimer.issueKey),
          ) ||
          tasks.find((task) => !task.isBlocked && task.key !== issue.key) ||
          null;
        setBlockerPrompt({ issue, mode: 'stopwatch', focusMinutes: 25, suggestion });
        return;
      }
      await doStart(issue);
    },
    [activeTimer, busy, doStart, notify, resumeTimer, tasks],
  );

  const handleStartIdle = useCallback(
    async (issueKey, mode, focusMinutes) => {
      const task = tasks.find((item) => item.key === issueKey);
      if (!task) {
        notify('That issue is not in your assigned queue anymore. Refresh the queue and try again.', { tone: 'error' });
        return;
      }
      if (task.isBlocked) {
        setBlockerPrompt({
          issue: task,
          mode,
          focusMinutes,
          suggestion: tasks.find((item) => !item.isBlocked && item.key !== task.key) || null,
        });
        return;
      }
      await doStart(task, { mode, focusMinutes });
    },
    [doStart, notify, tasks],
  );

  const handleSelectIssue = useCallback(
    async (issueKey) => {
      if (!activeTimer || issueKey === activeTimer.issueKey || busy) return;
      const task = tasks.find((item) => item.key === issueKey);
      if (!task) {
        notify('Could not find that issue in your assigned queue.', { tone: 'error' });
        return;
      }
      const mode = activeTimer.mode === 'pomodoro' ? 'pomodoro' : 'stopwatch';
      const focusMinutes = activeTimer.focusMinutes || 25;
      if (task.isBlocked) {
        setBlockerPrompt({
          issue: task,
          mode,
          focusMinutes,
          suggestion:
            tasks.find((item) => !item.isBlocked && item.key !== task.key && item.key !== activeTimer.issueKey) ||
            tasks.find((item) => !item.isBlocked && item.key !== task.key) ||
            null,
        });
        return;
      }
      await doStart(task, { mode, focusMinutes });
    },
    [activeTimer, busy, doStart, notify, tasks],
  );

  const handleConfirmBlocked = useCallback(async () => {
    const prompt = blockerPrompt;
    if (!prompt) return;
    setBlockerPrompt(null);
    await doStart(prompt.issue, { mode: prompt.mode, focusMinutes: prompt.focusMinutes });
  }, [blockerPrompt, doStart]);

  const handlePickSuggestion = useCallback(async () => {
    const prompt = blockerPrompt;
    if (!prompt || !prompt.suggestion) return;
    setBlockerPrompt(null);
    await doStart(prompt.suggestion, { mode: prompt.mode, focusMinutes: prompt.focusMinutes });
  }, [blockerPrompt, doStart]);

  /* ------------------------------ Pause / resume ----------------------------- */
  const handlePause = useCallback(async () => {
    const key = activeTimer?.issueKey;
    const res = await pauseTimer();
    if (res && res.ok) {
      notify(`Timer paused${key ? ` on ${key}` : ''}. Your elapsed time is safe.`, { tone: 'info' });
    } else {
      notify(res?.error || 'Could not pause the timer.', { tone: 'error' });
    }
  }, [activeTimer, notify, pauseTimer]);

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

  /* -------------------------------- Stop & log ------------------------------- */
  const handleStop = useCallback(async () => {
    const res = await stopTimer();
    if (!res || res.ok === false) {
      notify(res?.error || 'Could not stop the timer.', { tone: 'error' });
      return;
    }
    if (res.session) {
      setDraftSession(res.session);
      return;
    }
    if (res.shortSession) {
      notify('Timer stopped - sessions shorter than one second are not saved.', { tone: 'info' });
    } else if (res.alreadyStopped) {
      notify('There is no active timer to stop.', { tone: 'info' });
    }
  }, [notify, stopTimer]);

  const handleSubmitWorklog = useCallback(
    async ({ sessionId, comment, timeSpentSeconds }) => {
      const res = await syncWorklog({ sessionId, comment, timeSpentSeconds });
      if (res && res.ok) {
        const session = res.session || {};
        const seconds =
          Number(res.worklog?.timeSpentSeconds) || Number(session.worklog?.timeSpentSeconds) || timeSpentSeconds || 60;
        const issueKey = res.worklog?.issueKey || session.issueKey || '';
        notify(
          `Logged ${formatDuration(seconds * 1000)} to ${issueKey}${res.worklog?.id ? ` (worklog #${res.worklog.id})` : ''}. Open the issue's Work log tab to see it.`,
          { tone: 'success', title: 'Worklog logged to Jira', duration: 7000 },
        );
        showJiraFlag({
          id: `cp-worklog-${sessionId}`,
          title: 'Worklog logged to Jira',
          description: `${formatDuration(seconds * 1000)} added to ${issueKey}.`,
          type: 'success',
        });
        setDraftSession((current) => (current && current.id === sessionId ? null : current));
        taskState.reload({ silent: true });
        return { ok: true };
      }
      return { ok: false, error: res?.error || 'Could not log the worklog to Jira.' };
    },
    [notify, syncWorklog, taskState],
  );

  const handleSkipSession = useCallback(
    async (sessionId, fromModal = false) => {
      const res = await dismissSession(sessionId);
      if (res && res.ok) {
        notify(res.note || 'Session kept in your history, but not logged to Jira.', { tone: 'info' });
        if (fromModal) {
          setDraftSession((current) => (current && current.id === sessionId ? null : current));
        }
        return { ok: true };
      }
      return { ok: false, error: res?.error || 'Could not skip this session.' };
    },
    [dismissSession, notify],
  );

  const handleDismissRow = useCallback(
    async (session) => {
      const res = await handleSkipSession(session.id, false);
      if (!res.ok) notify(res.error, { tone: 'error' });
    },
    [handleSkipSession, notify],
  );

  /* ------------------------------ Create a task ----------------------------- */
  const loadCreateOptions = useCallback(async () => {
    setCreateOptionsLoading(true);
    setCreateOptionsError(null);
    try {
      const res = await callResolver('getCreateTaskOptions');
      setCreateOptions(res);
    } catch (err) {
      setCreateOptionsError(extractErrorMessage(err, 'Could not load Jira projects.'));
    } finally {
      setCreateOptionsLoading(false);
    }
  }, []);

  /** Loads the real creatable issue types of a project (createmeta). Stable reference. */
  const loadIssueTypes = useCallback(async (projectKey) => {
    try {
      const res = await callResolver('getProjectIssueTypes', { projectKey });
      return { ok: true, issueTypes: Array.isArray(res?.issueTypes) ? res.issueTypes : [] };
    } catch (err) {
      return { ok: false, error: extractErrorMessage(err, 'Could not load issue types for this project.') };
    }
  }, []);

  const closeCreateTask = useCallback(() => setCreateOpen(false), []);

  const openCreateTask = useCallback(() => {
    setCreateOpen(true);
    if (!createOptions) {
      loadCreateOptions();
    }
  }, [createOptions, loadCreateOptions]);

  // Pause background polling while any dialog is open. This keeps native
  // <select> dropdowns inside the create-task dialog from ever being closed
  // by a background refresh.
  const anyDialogOpen = createOpen || Boolean(draftSession) || Boolean(blockerPrompt);
  useEffect(() => {
    setPollingPaused(anyDialogOpen);
    return () => setPollingPaused(false);
  }, [anyDialogOpen, setPollingPaused]);

  const defaultCreateProjectKey = useMemo(() => {
    const fromActive = activeTimer ? String(activeTimer.issueKey || '').split('-')[0] : '';
    const fromTask = tasks[0]?.project?.key || '';
    return fromActive || fromTask || '';
  }, [activeTimer, tasks]);

  const handleCreateTask = useCallback(
    async (payload) => {
      let res;
      try {
        res = await callResolver('createTask', {
          projectKey: payload.projectKey,
          issueType: payload.issueType,
          summary: payload.summary,
          description: payload.description,
          priority: payload.priority,
          assignToMe: payload.assignToMe,
        });
      } catch (err) {
        return { ok: false, error: extractErrorMessage(err, 'Could not create the task.') };
      }
      if (!res || res.ok === false || !res.issue) {
        return { ok: false, error: res?.error || 'Could not create the task.' };
      }

      const issue = res.issue;
      notify(`Created ${issue.key}: ${truncate(issue.summary, 90)}${issue.assignedToMe ? ' — assigned to you' : ''}.`, {
        tone: 'success',
        title: 'Task created in Jira',
        duration: 6000,
      });
      if (issue.note) {
        notify(issue.note, { tone: 'info', duration: 7500 });
      }
      showJiraFlag({
        id: `cp-created-${issue.key}`,
        title: 'Task created in Jira',
        description: `${issue.key}: ${truncate(issue.summary, 90)}`,
        type: 'success',
      });

      setCreateOpen(false);
      reloadTasks({ silent: true });
      // Jira's enhanced search can take a moment to index a brand-new issue.
      window.setTimeout(() => reloadTasks({ silent: true }), 2500);

      if (payload.startFocus) {
        await doStart(
          {
            key: issue.key,
            summary: issue.summary,
            project: { key: issue.projectKey, name: '' },
            isBlocked: false,
            blockedBy: [],
            priority: { name: issue.priority || 'Medium', rank: 3 },
          },
          { mode: 'stopwatch', focusMinutes: 25 },
        );
      }
      return { ok: true, issue };
    },
    [doStart, notify, reloadTasks],
  );

  /* --------------------------- Row actions (table) -------------------------- */
  const handleOpenIssue = useCallback(
    async (issueKey) => {
      const res = await openJiraIssue(issueKey);
      if (!res.ok) {
        notify(res.error || 'Could not open that issue in Jira.', { tone: 'error' });
      }
    },
    [notify],
  );

  /** STATUS column: start (idle), pause (running on this row) or resume (paused on this row). */
  const handleRowStatus = useCallback(
    async (issue) => {
      if (!issue || busy) return;
      if (activeTimer && activeTimer.issueKey === issue.key) {
        if (activeTimer.status === 'running') {
          await handlePause();
        } else {
          await handleResume();
        }
        return;
      }
      await handleFocus(issue);
    },
    [activeTimer, busy, handleFocus, handlePause, handleResume],
  );

  /** ACTIONS clock button: stop & log when active, open pending draft, or start focus. */
  const handleRowClock = useCallback(
    async (issue) => {
      if (!issue || busy) return;
      if (activeTimer && activeTimer.issueKey === issue.key) {
        await handleStop();
        return;
      }
      const pendingSession = (dashboard?.sessions || []).find(
        (session) => session.issueKey === issue.key && (session.worklog?.status || 'pending') === 'pending',
      );
      if (pendingSession) {
        setDraftSession(pendingSession);
        return;
      }
      await handleFocus(issue);
    },
    [activeTimer, busy, dashboard, handleFocus, handleStop],
  );

  /* --------------------------------- Refresh -------------------------------- */
  const handleRefreshAll = useCallback(async () => {
    setRefreshingAll(true);
    try {
      await Promise.all([refreshDashboard(), taskState.reload({ silent: true })]);
    } finally {
      setRefreshingAll(false);
    }
  }, [refreshDashboard, taskState]);

  /* ---------------------------------- Coach --------------------------------- */
  const handleOpenCoach = useCallback(
    async (prompt) => {
      const res = await openContextPulseCoach(prompt || DEFAULT_COACH_PROMPT);
      if (res.ok) {
        setCoachNote('');
        return;
      }
      setCoachNote(res.reason);
      notify(res.reason, { tone: 'warning', title: 'Rovo Coach unavailable here', duration: 9000 });
    },
    [notify],
  );

  return (
    <div className="ws-page">
      <div className="ws-shell">
        <header className="ws-header">
          <div className="ws-brand">
            <span className="ws-brand__mark">
              <Icon name="pulse" size={24} strokeWidth={2.1} />
            </span>
            <div className="ws-brand__text">
              <div className="ws-brand__row">
                <h1 className="ws-title">Focus Workspace</h1>
                <span className="ws-tagline">Build with context. Ship with confidence.</span>
              </div>
              <p className="ws-subtitle">
                A context-aware focus timer, blocker radar and smart worklog companion that stays in sync across every
                Jira issue.
              </p>
            </div>
          </div>
          <div className="ws-header__actions">
            {stats?.focusHealth ? <FocusHealthPill health={stats.focusHealth} /> : null}
            <button
              type="button"
              className="cp-btn cp-btn--secondary"
              onClick={handleRefreshAll}
              disabled={refreshingAll || loading}
              title="Refresh sessions, blockers and assigned issues from Jira"
            >
              {refreshingAll ? <Spinner size={14} /> : <Icon name="refresh" size={15} />}
              Refresh
            </button>
            <button type="button" className="cp-btn cp-btn--primary" onClick={() => handleOpenCoach()}>
              <Icon name="sparkle" size={15} />
              Ask ContextPulse Coach
            </button>
          </div>
        </header>

        {dashboard?.warnings?.length ? (
          <div className="ws-warnings">
            {dashboard.warnings.map((warning, index) => (
              <InfoBanner key={index} tone="warning" icon="alert">
                {warning}
              </InfoBanner>
            ))}
          </div>
        ) : null}

        {error && !dashboard ? (
          <div className="cp-card ws-fatal">
            <ErrorBanner
              title="Could not load Focus Workspace"
              message={error}
              onRetry={() => refreshDashboard()}
              retryLabel="Try again"
            />
          </div>
        ) : (
          <>
            <KpiBar activeTimer={activeTimer} todayFocusLiveMs={todayFocusLiveMs} stats={stats} loading={loading} />
            <div className="ws-grid">
              <main className="ws-main">
                <TaskQueue
                  tasks={tasks}
                  loading={taskState.loading}
                  refreshing={taskState.refreshing}
                  error={taskState.error}
                  activeTimer={activeTimer}
                  activeTodayMs={activeTodayMsLive}
                  todayByIssue={stats?.todayByIssue || {}}
                  now={now}
                  busy={busy}
                  filter={filter}
                  onFilterChange={setFilter}
                  onStatusAction={handleRowStatus}
                  onClockAction={handleRowClock}
                  onOpenIssue={handleOpenIssue}
                  onRetry={() => taskState.reload({ silent: taskState.tasks.length > 0 })}
                  onCreateTask={openCreateTask}
                />
                <FocusBreakdownChart
                  breakdown={stats?.breakdown || []}
                  totalMs={todayFocusLiveMs}
                  loading={loading}
                  onOpenIssue={handleOpenIssue}
                  activeKey={activeTimer?.issueKey || ''}
                  activeTodayMs={activeTodayMsLive}
                />
                <RecentSessions
                  sessions={dashboard?.sessions || []}
                  activeTimer={activeTimer}
                  liveElapsedMs={liveElapsedMs}
                  now={now}
                  busy={busy}
                  onStop={handleStop}
                  onOpenIssue={handleOpenIssue}
                  onLogWorklog={(session) => setDraftSession(session)}
                  onDismissSession={handleDismissRow}
                />
              </main>
              <aside className="ws-side" aria-label="Focus insights">
                <FocusInsights
                  stats={stats}
                  recentSwitches={dashboard?.recentSwitches || []}
                  now={now}
                  loading={loading}
                  coachNote={coachNote}
                  onOpenCoach={handleOpenCoach}
                />
                {error && dashboard ? (
                  <ErrorBanner
                    title="Refresh failed"
                    message={error}
                    onRetry={() => refreshDashboard()}
                    retryLabel="Retry"
                  />
                ) : null}
              </aside>
            </div>
          </>
        )}
      </div>

      <FloatingTimer
        activeTimer={activeTimer}
        liveElapsedMs={liveElapsedMs}
        now={now}
        tasks={tasks}
        tasksLoading={taskState.loading}
        tasksError={taskState.error}
        busy={busy}
        onStart={handleStartIdle}
        onPause={handlePause}
        onResume={handleResume}
        onStop={handleStop}
        onSelectIssue={handleSelectIssue}
        onRetryTasks={() => taskState.reload({ silent: false })}
      />

      {draftSession ? (
        <WorklogDraftModal
          session={draftSession}
          busy={busy === 'syncWorklog' || busy === 'dismissSession'}
          onSubmit={handleSubmitWorklog}
          onSkip={(sessionId) => handleSkipSession(sessionId, true)}
          onCancel={() => setDraftSession(null)}
        />
      ) : null}

      {createOpen ? (
        <CreateTaskModal
          options={createOptions}
          optionsLoading={createOptionsLoading}
          optionsError={createOptionsError}
          defaultProjectKey={defaultCreateProjectKey}
          onRetryOptions={loadCreateOptions}
          loadIssueTypes={loadIssueTypes}
          onCancel={closeCreateTask}
          onCreate={handleCreateTask}
        />
      ) : null}

      {blockerPrompt ? (
        <BlockerConfirmDialog
          prompt={blockerPrompt}
          busy={Boolean(busy)}
          onCancel={() => setBlockerPrompt(null)}
          onConfirm={handleConfirmBlocked}
          onPickSuggestion={handlePickSuggestion}
        />
      ) : null}

      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
