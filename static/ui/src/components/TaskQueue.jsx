import React, { useEffect, useState } from 'react';
import Icon from './Icons';
import { EmptyState, ErrorBanner, IssueKey, Lozenge, Skeleton, Spinner } from './ui';
import {
  formatDateShort,
  formatHms,
  formatTime12,
  initialsOf,
  issueAgeDay,
  pluralize,
  priorityTone,
  truncate,
} from '../utils/format';

const COLUMN_COUNT = 7;

/**
 * Single assignee avatar shown inside the Active Task Queue table.
 * Ring state mirrors the timer for this row:
 *   running -> blue active ring (pulsing)   paused -> dimmed + "Paused" micro-label
 *   idle    -> neutral ring
 * Falls back to clean initials if unassigned or if the Jira image fails to load.
 */
function AssigneeAvatar({ assignee, state }) {
  const [failed, setFailed] = useState(false);
  const displayName = assignee?.displayName || 'Unassigned';
  // Initials only: remote avatar hosts would need egress permissions, which
  // would make the app ineligible for Runs on Atlassian.
  const url = '';

  useEffect(() => {
    setFailed(false);
  }, [url]);

  const showImage = Boolean(url) && !failed;
  const initials = assignee ? initialsOf(displayName) : '\u2013';
  const stateLabel = state === 'running' ? 'timer running' : state === 'paused' ? 'timer paused' : 'idle';

  return (
    <div className={`tq-assignee tq-assignee--${state}`} title={`${displayName} (${stateLabel})`}>
      <span className={`tq-avatar-ring tq-avatar-ring--${state}`} role="img" aria-label={displayName}>
        {showImage ? (
          <img
            className="tq-avatar"
            src={url}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setFailed(true)}
          />
        ) : (
          <span className={`tq-avatar tq-avatar--initials ${assignee ? '' : 'tq-avatar--unassigned'}`} aria-hidden="true">
            {initials}
          </span>
        )}
      </span>
      {state === 'paused' ? <span className="tq-assignee__micro">Paused</span> : null}
    </div>
  );
}

function statusLozengeFor(task) {
  const key = task.status?.categoryKey;
  if (key === 'indeterminate') return 'blue';
  if (key === 'done') return 'green';
  return 'neutral';
}

/**
 * Active Task Queue - a clean light-theme table of the user's assigned,
 * not-Done Jira issues (POST /rest/api/3/search/jql).
 *
 * Columns: TASK · ASSIGNED TO · START · COMPLETE · DURATION · STATUS · ACTIONS
 *
 * - Issue keys, titles and the edit/open icon call `onOpenIssue(key)` which
 *   uses @forge/bridge `router.open('/browse/KEY')`.
 * - STATUS is a single compact timer button (start / pause / resume).
 * - ACTIONS holds two icon buttons: worklog draft (clock) and open in Jira (pencil).
 */
export default function TaskQueue({
  tasks = [],
  loading = false,
  refreshing = false,
  error = null,
  activeTimer = null,
  activeTodayMs = 0,
  todayByIssue = {},
  now = Date.now(),
  busy = '',
  filter = 'all',
  onFilterChange,
  onStatusAction,
  onClockAction,
  onOpenIssue,
  onRetry,
  onCreateTask,
  starter = null,
  onStartStarter,
}) {
  const unblocked = tasks.filter((task) => !task.isBlocked);
  const blockedCount = tasks.length - unblocked.length;
  const visible = filter === 'unblocked' ? unblocked : tasks;
  const activeKey = activeTimer?.issueKey || '';
  const working = Boolean(busy);

  const openIssue = (event, issueKey) => {
    if (event) event.stopPropagation();
    if (onOpenIssue) onOpenIssue(issueKey);
  };

  return (
    <section className="cp-card tq" data-tour="queue" aria-labelledby="tq-title">
      <header className="cp-card__head tq__head">
        <div>
          <h2 id="tq-title" className="cp-card__title">
            <Icon name="list" size={16} />
            Active Task Queue
          </h2>
          <p className="cp-card__desc">
            Assigned, not-Done issues from Jira. Click an issue key or title to open it in Jira, start or pause focus
            right from the table, and log worklogs from the smart draft.
          </p>
        </div>
        <div className="tq__tools">
          <div className="cp-segment" role="tablist" aria-label="Filter assigned issues">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`cp-segment__btn ${filter === 'all' ? 'is-active' : ''}`}
              onClick={() => onFilterChange && onFilterChange('all')}
            >
              All Assigned
              <span className="cp-segment__count">{tasks.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'unblocked'}
              className={`cp-segment__btn ${filter === 'unblocked' ? 'is-active' : ''}`}
              onClick={() => onFilterChange && onFilterChange('unblocked')}
            >
              Unblocked Only
              <span className="cp-segment__count">{unblocked.length}</span>
            </button>
          </div>
          <button
            type="button"
            className="cp-btn cp-btn--primary cp-btn--sm tq__new"
            onClick={onCreateTask}
            title="Create a new Jira task assigned to you"
          >
            <Icon name="plus" size={13} strokeWidth={2.2} />
            New task
          </button>
          <button
            type="button"
            className="cp-iconbtn cp-iconbtn--bordered"
            onClick={onRetry}
            disabled={refreshing || loading}
            aria-label="Refresh assigned issues"
            title="Refresh assigned issues from Jira"
          >
            {refreshing ? <Spinner size={14} /> : <Icon name="refresh" size={15} />}
          </button>
        </div>
      </header>

      <div className="tq-table-wrap">
        <table className="tq-table">
          <thead>
            <tr>
              <th scope="col" className="tq-col tq-col--task">
                Task
              </th>
              <th scope="col" className="tq-col tq-col--assignee">
                Assigned to
              </th>
              <th scope="col" className="tq-col tq-col--time tq-col--start">
                Start
              </th>
              <th scope="col" className="tq-col tq-col--time tq-col--complete">
                Complete
              </th>
              <th scope="col" className="tq-col tq-col--duration">
                Duration
              </th>
              <th scope="col" className="tq-col tq-col--status">
                Status
              </th>
              <th scope="col" className="tq-col tq-col--actions">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [0, 1, 2, 3].map((row) => (
                <tr key={row} className="tq-tr tq-tr--skeleton">
                  <td className="tq-td tq-td--task">
                    <Skeleton width={120} height={14} />
                    <Skeleton width="72%" height={13} style={{ marginTop: 8 }} />
                  </td>
                  <td className="tq-td tq-td--center">
                    <Skeleton width={32} height={32} radius={16} style={{ margin: '0 auto' }} />
                  </td>
                  <td className="tq-td tq-col--time tq-col--start">
                    <Skeleton width={52} height={12} />
                  </td>
                  <td className="tq-td tq-col--time tq-col--complete">
                    <Skeleton width={52} height={12} />
                  </td>
                  <td className="tq-td">
                    <Skeleton width={70} height={14} />
                  </td>
                  <td className="tq-td tq-td--center">
                    <Skeleton width={28} height={28} radius={14} />
                  </td>
                  <td className="tq-td tq-td--center">
                    <Skeleton width={56} height={28} radius={6} />
                  </td>
                </tr>
              ))
            ) : error && tasks.length === 0 ? (
              <tr className="tq-tr">
                <td className="tq-td tq-td--state" colSpan={COLUMN_COUNT}>
                  <ErrorBanner title="Could not load assigned issues" message={error} onRetry={onRetry} retryLabel="Retry" />
                </td>
              </tr>
            ) : tasks.length === 0 ? (
              <tr className="tq-tr">
                <td className="tq-td tq-td--state" colSpan={COLUMN_COUNT}>
                  <EmptyState
                    art="focus"
                    title="Nothing is assigned to you"
                    action={
                      <button type="button" className="cp-btn cp-btn--primary" onClick={onCreateTask}>
                        <Icon name="plus" size={14} />
                        New task
                      </button>
                    }
                  >
                    Pick a recent issue below to start a timer in under a minute, or create a task. New work appears
                    here as soon as it is assigned to you.
                  </EmptyState>
                  {starter && (starter.loading || starter.tasks.length > 0 || starter.error) ? (
                    <div className="tq-starter" aria-label="Recent issues you can focus on">
                      <h3 className="tq-starter__title">Recent issues in your Jira projects</h3>
                      {starter.loading ? (
                        <Skeleton width="100%" height={34} />
                      ) : starter.error ? (
                        <p className="tq-starter__error">{starter.error}</p>
                      ) : (
                        <ul>
                          {starter.tasks.slice(0, 5).map((task) => (
                            <li key={task.key}>
                              <IssueKey>{task.key}</IssueKey>
                              <span className="tq-starter__summary" title={task.summary}>{task.summary}</span>
                              {task.isBlocked ? <Lozenge tone="red" icon="alert">Blocked</Lozenge> : null}
                              <button
                                type="button"
                                className="cp-btn cp-btn--secondary cp-btn--sm"
                                disabled={Boolean(busy)}
                                onClick={() => onStartStarter && onStartStarter(task)}
                              >
                                <Icon name="play" size={11} />
                                Start focus
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </td>
              </tr>
            ) : visible.length === 0 ? (
              <tr className="tq-tr">
                <td className="tq-td tq-td--state" colSpan={COLUMN_COUNT}>
                  <EmptyState
                    art="path"
                    title="Every assigned issue is blocked"
                    action={
                      <button type="button" className="cp-btn cp-btn--secondary" onClick={() => onFilterChange && onFilterChange('all')}>
                        Show all assigned
                      </button>
                    }
                  >
                    {pluralize(blockedCount, 'assigned issue is', 'assigned issues are')} waiting on unresolved blockers.
                    Unblock one, or switch to All Assigned to see them.
                  </EmptyState>
                </td>
              </tr>
            ) : (
              visible.map((task) => {
                const isActive = activeKey === task.key;
                const isRunning = isActive && activeTimer.status === 'running';
                const isPaused = isActive && !isRunning;
                const info = todayByIssue[task.key] || null;
                // Live DURATION = finalized sessions today + the active timer's live
                // portion today. Using the finalized base (not the last snapshot)
                // keeps the clock monotonic across polling re-syncs.
                const finalizedMs = Number(info?.finalizedMs ?? info?.ms) || 0;
                const durationMs = finalizedMs + (isActive ? Number(activeTodayMs) || 0 : 0);
                const startedAt = Number(info?.startedAt) || (isActive ? Number(activeTimer.startedAt) || null : null);
                const completedAt = Number(info?.completedAt) || null;
                const ageDay = issueAgeDay(task.created, now);
                const blockerKeys = (task.blockedBy || []).map((blocker) => blocker.key);
                const pendingSessionId = info?.pendingSessionId || null;
                const avatarState = isRunning ? 'running' : isPaused ? 'paused' : 'idle';

                const starting = busy === `start:${task.key}` || (busy === 'resume' && isPaused);
                const pausing = busy === 'pause' && isRunning;
                const stopping = busy === 'stop' && isActive;

                const statusTitle = isRunning
                  ? `Pause timer on ${task.key}`
                  : isPaused
                    ? `Resume timer on ${task.key}`
                    : task.isBlocked
                      ? `Start focusing on ${task.key} (blocked by ${blockerKeys.join(', ')} — you will be asked to confirm)`
                      : activeKey
                        ? `Switch the timer from ${activeKey} to ${task.key}`
                        : `Start focusing on ${task.key}`;

                const clockLit = isActive || Boolean(pendingSessionId);
                const clockTitle = isActive
                  ? `Stop timer on ${task.key} and open the worklog draft`
                  : pendingSessionId
                    ? `Review the pending worklog draft for ${task.key}`
                    : `Start focusing on ${task.key} (log time when you stop)`;

                return (
                  <tr
                    key={task.key}
                    className={`tq-tr ${isActive ? 'is-active' : ''} ${task.isBlocked ? 'is-blocked' : ''} ${
                      isRunning ? 'is-running' : isPaused ? 'is-paused' : ''
                    }`}
                  >
                    {/* ------------------------------- TASK ------------------------------- */}
                    <td className="tq-td tq-td--task">
                      <div className="tq-task__top">
                        <button
                          type="button"
                          className="tq-keybtn"
                          onClick={(event) => openIssue(event, task.key)}
                          title={`Open ${task.key} in Jira`}
                          aria-label={`Open ${task.key} in Jira`}
                        >
                          <IssueKey>{task.key}</IssueKey>
                        </button>
                        {ageDay ? (
                          <span className="tq-age" title={`Created ${formatDateShort(task.created)}`}>
                            Day {ageDay}
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="tq-titlebtn"
                        onClick={(event) => openIssue(event, task.key)}
                        title={`${task.summary} — open ${task.key} in Jira`}
                      >
                        {task.summary}
                      </button>
                      <div className="tq-meta">
                        <span className="tq-meta__type">{task.issueType}</span>
                        <span
                          className={`tq-prio prio--${priorityTone(task.priority?.name, task.priority?.rank)}`}
                          title={`${task.priority?.name || 'Medium'} priority`}
                        >
                          <span className="prio__dot" />
                          {task.priority?.name || 'Medium'}
                        </span>
                        <Lozenge tone={statusLozengeFor(task)}>{task.status?.name || 'Open'}</Lozenge>
                        {task.isBlocked ? (
                          <Lozenge
                            tone="red"
                            icon="alert"
                            title={(task.blockedBy || [])
                              .map(
                                (blocker) =>
                                  `${blocker.key}: ${blocker.status?.name || 'Unresolved'} — ${blocker.summary || ''}`,
                              )
                              .join('\n')}
                          >
                            Blocked · {blockerKeys.slice(0, 2).join(', ')}
                            {blockerKeys.length > 2 ? ` +${blockerKeys.length - 2}` : ''}
                          </Lozenge>
                        ) : null}
                      </div>
                    </td>

                    {/* ----------------------------- ASSIGNED TO ---------------------------- */}
                    <td className="tq-td tq-td--center">
                      <AssigneeAvatar assignee={task.assignee} state={avatarState} />
                    </td>

                    {/* -------------------------------- START ------------------------------- */}
                    <td className="tq-td tq-col--time tq-col--start">
                      <span className="tq-time">{startedAt ? formatTime12(startedAt) : '-'}</span>
                    </td>

                    {/* ------------------------------ COMPLETE ------------------------------ */}
                    <td className="tq-td tq-col--time tq-col--complete">
                      <span className="tq-time">{completedAt ? formatTime12(completedAt) : '-'}</span>
                    </td>

                    {/* ------------------------------ DURATION ------------------------------ */}
                    <td className="tq-td tq-td--duration">
                      <span className={`tq-duration ${isRunning ? 'is-live' : ''} ${durationMs > 0 ? '' : 'is-zero'}`}>
                        {formatHms(durationMs)}
                      </span>
                    </td>

                    {/* ------------------------------- STATUS ------------------------------- */}
                    <td className="tq-td tq-td--center">
                      <button
                        type="button"
                        className={`tq-statusbtn ${isRunning ? 'is-running' : isPaused ? 'is-paused' : 'is-idle'}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (onStatusAction) onStatusAction(task);
                        }}
                        disabled={working}
                        aria-label={statusTitle}
                        title={statusTitle}
                        data-timer-state={isRunning ? 'running' : isPaused ? 'paused' : 'idle'}
                      >
                        {starting || pausing ? (
                          <Spinner size={13} />
                        ) : (
                          <Icon
                            name={isRunning ? 'pause' : 'play'}
                            size={isRunning ? 14 : 12}
                            strokeWidth={isRunning ? 2.2 : 1.6}
                          />
                        )}
                      </button>
                    </td>

                    {/* ------------------------------- ACTIONS ------------------------------ */}
                    <td className="tq-td tq-td--center">
                      <div className="tq-actions">
                        <button
                          type="button"
                          className={`tq-iconact tq-iconact--clock ${clockLit ? 'is-lit' : ''}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (onClockAction) onClockAction(task);
                          }}
                          disabled={working}
                          aria-label={clockTitle}
                          title={clockTitle}
                        >
                          {stopping ? <Spinner size={13} /> : <Icon name="clock" size={15} />}
                        </button>
                        <button
                          type="button"
                          className="tq-iconact tq-iconact--open"
                          onClick={(event) => openIssue(event, task.key)}
                          aria-label={`Open ${task.key} in Jira`}
                          title={`Open ${task.key} in Jira`}
                        >
                          <Icon name="pencil" size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {error && tasks.length > 0 ? (
        <div className="tq__stale" role="status">
          <Icon name="alert" size={13} />
          <span>Showing cached results — refresh failed: {truncate(error, 140)}</span>
          <button type="button" className="cp-btn cp-btn--subtle cp-btn--sm" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : null}
    </section>
  );
}
