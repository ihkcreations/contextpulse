import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icons';
import { IssueKey, Skeleton, Spinner } from './ui';
import { formatClock, formatTimeOfDay, truncate } from '../utils/format';

const STORAGE_KEY = 'contextpulse.floatingTimer.v1';
const EDGE_MARGIN = 8;
const DEFAULT_OFFSET = 24;
const BREAK_MS = 5 * 60 * 1000;

function readStored() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (error) {
    return null;
  }
}

function writeStored(value) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch (error) {
    /* storage may be unavailable in some private browsing modes */
  }
}

function clampPosition(x, y, width, height) {
  const viewportW = window.innerWidth || 1024;
  const viewportH = window.innerHeight || 768;
  const maxX = Math.max(EDGE_MARGIN, viewportW - width - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, viewportH - height - EDGE_MARGIN);
  return {
    x: Math.min(Math.max(EDGE_MARGIN, x), maxX),
    y: Math.min(Math.max(EDGE_MARGIN, y), maxY),
  };
}

/**
 * Memoized native <select>. Keeping the select in a React.memo child means the
 * HUD's live clock ticks and background polling re-renders never touch the
 * <select> DOM, so an open issue dropdown stays open while the timer ticks.
 */
const IssueSelect = React.memo(function IssueSelect({ id, className, value, options, onChange, disabled, ariaLabel, title }) {
  return (
    <select
      id={id}
      className={className}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title}
    >
      {options.map((option) => (
        <option key={option.key} value={option.key}>
          {option.label}
        </option>
      ))}
    </select>
  );
});

/**
 * FloatingTimer - a freely draggable focus HUD that lives INSIDE the Focus
 * Workspace (jira:globalPage) Custom UI canvas. It never touches Jira's parent
 * DOM: dragging is implemented with pointer events, constrained to the
 * workspace viewport, and the position + minimized state persist in
 * localStorage so the widget stays where the user left it.
 */
export default function FloatingTimer({
  activeTimer,
  liveElapsedMs = 0,
  now = Date.now(),
  tasks = [],
  tasksLoading = false,
  tasksError = null,
  busy = '',
  onStart,
  onPause,
  onResume,
  onStop,
  onSelectIssue,
  onRetryTasks,
}) {
  const cardRef = useRef(null);
  const posRef = useRef(null);
  const dragRef = useRef(null);
  const breakTimerIdRef = useRef(null);

  const [minimized, setMinimized] = useState(() => Boolean(readStored()?.minimized));
  const [pos, setPos] = useState(() => {
    const stored = readStored();
    return stored && Number.isFinite(stored.x) && Number.isFinite(stored.y) ? { x: stored.x, y: stored.y } : null;
  });
  const [size, setSize] = useState({ w: 348, h: 420 });
  const [dragging, setDragging] = useState(false);

  // Idle state: issue picker + mode toggle
  const [selectedKey, setSelectedKey] = useState('');
  const [idleMode, setIdleMode] = useState('stopwatch');

  // Pomodoro break countdown (purely presentational, per completed block)
  const [breakEndsAt, setBreakEndsAt] = useState(null);

  useEffect(() => {
    posRef.current = pos;
  }, [pos]);

  /* ------------------- Measure + clamp inside workspace bounds ------------------- */
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return undefined;

    const update = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h) return;
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      setPos((prev) => {
        let next;
        if (prev) {
          next = clampPosition(prev.x, prev.y, w, h);
        } else {
          const stored = readStored();
          if (stored && Number.isFinite(stored.x) && Number.isFinite(stored.y)) {
            next = clampPosition(stored.x, stored.y, w, h);
          } else {
            next = clampPosition(window.innerWidth - w - DEFAULT_OFFSET, window.innerHeight - h - DEFAULT_OFFSET, w, h);
          }
        }
        if (prev && Math.abs(prev.x - next.x) < 0.5 && Math.abs(prev.y - next.y) < 0.5) {
          return prev;
        }
        return next;
      });
    };

    update();
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(update);
      observer.observe(el);
    }
    window.addEventListener('resize', update);
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [minimized]);

  /* ---------------------------- Drag via pointer events --------------------------- */
  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target && event.target.closest && event.target.closest('button, select, input, textarea, a')) return;
    const start = posRef.current || { x: 0, y: 0 };
    dragRef.current = {
      pointerId: event.pointerId,
      dx: event.clientX - start.x,
      dy: event.clientY - start.y,
      w: cardRef.current?.offsetWidth || size.w,
      h: cardRef.current?.offsetHeight || size.h,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (error) {
      /* pointer capture is best-effort */
    }
    setDragging(true);
    event.preventDefault();
  };

  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const next = clampPosition(event.clientX - drag.dx, event.clientY - drag.dy, drag.w, drag.h);
    // Keep the ref in sync immediately so pointerup always persists the final
    // position, even if React has not re-rendered between move events.
    posRef.current = next;
    setPos((prev) => (prev && Math.abs(prev.x - next.x) < 0.5 && Math.abs(prev.y - next.y) < 0.5 ? prev : next));
  };

  const endDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch (error) {
      /* ignore */
    }
    const current = posRef.current;
    if (current) {
      writeStored({ x: Math.round(current.x), y: Math.round(current.y), minimized });
    }
  };

  const toggleMinimize = () => {
    const next = !minimized;
    setMinimized(next);
    const current = posRef.current;
    if (current) {
      writeStored({ x: Math.round(current.x), y: Math.round(current.y), minimized: next });
    }
  };

  /* --------------------------- Break countdown effect --------------------------- */
  useEffect(() => {
    if (activeTimer?.pomodoroComplete && activeTimer.id) {
      if (breakTimerIdRef.current !== activeTimer.id) {
        breakTimerIdRef.current = activeTimer.id;
        setBreakEndsAt(Date.now() + BREAK_MS);
      }
    } else if (!activeTimer) {
      breakTimerIdRef.current = null;
      setBreakEndsAt(null);
    }
  }, [activeTimer]);

  const breakRemainingMs = breakEndsAt ? Math.max(0, breakEndsAt - now) : 0;

  /* ------------------------------ Idle picker state ----------------------------- */
  useEffect(() => {
    if (!tasks || tasks.length === 0) {
      if (selectedKey) setSelectedKey('');
      return;
    }
    if (!selectedKey || !tasks.some((task) => task.key === selectedKey)) {
      const firstUnblocked = tasks.find((task) => !task.isBlocked) || tasks[0];
      setSelectedKey(firstUnblocked.key);
    }
  }, [tasks, selectedKey]);

  // Option lists are memoized on primitive values so the memoized IssueSelect
  // only re-renders when the issue list or the active issue actually changes.
  const activeKey = activeTimer?.issueKey || '';
  const activeSummary = activeTimer?.issueSummary || '';
  const activeBlockedFlag = Boolean(activeTimer?.isBlocked);
  const activeSelectOptions = useMemo(() => {
    const list = Array.isArray(tasks) ? [...tasks] : [];
    if (activeKey && !list.some((task) => task.key === activeKey)) {
      list.unshift({ key: activeKey, summary: activeSummary, isBlocked: activeBlockedFlag });
    }
    return list.map((task) => ({
      key: task.key,
      label: `${task.key} \u00b7 ${truncate(task.summary || '', 34)}${task.isBlocked ? ' (blocked)' : ''}`,
    }));
  }, [tasks, activeKey, activeSummary, activeBlockedFlag]);

  const idleSelectOptions = useMemo(
    () =>
      (Array.isArray(tasks) ? tasks : []).map((task) => ({
        key: task.key,
        label: `${task.key} \u00b7 ${truncate(task.summary || '', 32)}${task.isBlocked ? ' (blocked)' : ''}`,
      })),
    [tasks],
  );

  const onSelectIssueRef = useRef(onSelectIssue);
  useEffect(() => {
    onSelectIssueRef.current = onSelectIssue;
  }, [onSelectIssue]);
  const handleActiveSelectChange = useCallback((issueKey) => {
    if (onSelectIssueRef.current) onSelectIssueRef.current(issueKey);
  }, []);

  const working = Boolean(busy);
  const isRunning = activeTimer?.status === 'running';
  const isComplete = Boolean(activeTimer?.pomodoroComplete);
  const isOvertime = Boolean(activeTimer?.isOvertime);

  const stateKey = !activeTimer ? 'idle' : isComplete ? 'complete' : isRunning ? 'running' : 'paused';
  const stateLabel = !activeTimer
    ? 'Idle'
    : isComplete
      ? 'Block complete'
      : isOvertime
        ? 'Overtime'
        : isRunning
          ? 'Focusing'
          : 'Paused';

  const targetMs = Number(activeTimer?.targetMs) || 0;
  const progressPct = activeTimer && targetMs ? Math.min(100, Math.round((liveElapsedMs / targetMs) * 100)) : 0;
  const focusMinutes = activeTimer?.focusMinutes || 25;
  const primaryBlockers = activeTimer?.blockedBy || [];

  const style = pos
    ? { left: `${Math.round(pos.x)}px`, top: `${Math.round(pos.y)}px` }
    : { left: '0px', top: '0px', visibility: 'hidden' };

  /* --------------------------- Pill control handlers -------------------------- */
  // Buttons inside the draggable pill stop pointerdown from bubbling so clicking
  // Pause / Resume / Stop / Expand never starts a drag.
  const stopPointer = (event) => {
    event.stopPropagation();
  };
  const pillToggleLabel = isRunning ? 'Pause timer' : isComplete ? 'Keep going (overtime)' : 'Resume timer';
  const handlePillToggle = (event) => {
    event.stopPropagation();
    if (working) return;
    if (isRunning) {
      if (onPause) onPause();
    } else if (onResume) {
      onResume();
    }
  };
  const handlePillStop = (event) => {
    event.stopPropagation();
    if (working) return;
    if (onStop) onStop();
  };

  /* ---------------------------------- Pill ---------------------------------- */
  if (minimized) {
    return (
      <div
        ref={cardRef}
        className={`ft-card ft-card--min ${dragging ? 'is-dragging' : ''}`}
        style={style}
        data-testid="floating-timer"
        data-state={stateKey}
      >
        <div
          className="ft-pill"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title="Drag to move"
        >
          <span className={`ft-dot ft-dot--${stateKey}`} />
          <span className="ft-pill__time">{activeTimer ? formatClock(liveElapsedMs) : 'Idle'}</span>
          {activeTimer ? <span className="ft-pill__key">{activeTimer.issueKey}</span> : <span className="ft-pill__label">ContextPulse</span>}
          {isComplete ? <span className="ft-pill__tag">Log it</span> : null}
          {activeTimer?.isBlocked ? <Icon name="alert" size={13} className="ft-pill__alert" title="Blocked by an unresolved issue link" /> : null}
          {activeTimer ? (
            <span className="ft-pill__actions">
              <button
                type="button"
                className={`ft-pillbtn ft-pillbtn--toggle ${isRunning ? '' : 'is-play'}`}
                onPointerDown={stopPointer}
                onClick={handlePillToggle}
                disabled={working}
                aria-label={pillToggleLabel}
                title={pillToggleLabel}
              >
                {busy === 'pause' || busy === 'resume' ? (
                  <Spinner size={12} />
                ) : (
                  <Icon
                    name={isRunning ? 'pause' : 'play'}
                    size={isRunning ? 13 : 11}
                    strokeWidth={isRunning ? 2.3 : 1.6}
                  />
                )}
              </button>
              <button
                type="button"
                className="ft-pillbtn ft-pillbtn--stop"
                onPointerDown={stopPointer}
                onClick={handlePillStop}
                disabled={working}
                aria-label={`Stop ${activeTimer.issueKey} and open the worklog draft`}
                title="Stop & log worklog"
              >
                {busy === 'stop' ? <Spinner size={12} /> : <Icon name="stop" size={11} />}
              </button>
            </span>
          ) : null}
          <button
            type="button"
            className="ft-iconbtn ft-iconbtn--pill"
            onPointerDown={stopPointer}
            onClick={(event) => {
              event.stopPropagation();
              toggleMinimize();
            }}
            aria-label="Expand timer"
            title="Expand timer"
          >
            <Icon name="collapse" size={15} />
          </button>
        </div>
      </div>
    );
  }

  /* -------------------------------- Expanded -------------------------------- */
  return (
    <div
      ref={cardRef}
      className={`ft-card ${dragging ? 'is-dragging' : ''}`}
      style={style}
      data-testid="floating-timer"
      data-state={stateKey}
    >
      <div
        className="ft-head"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        title="Drag to move the timer anywhere in the workspace"
      >
        <span className="ft-grip" aria-hidden="true">
          <Icon name="grip" size={14} />
        </span>
        <span className="ft-brand">
          <span className="ft-brand__mark">
            <Icon name="pulse" size={13} strokeWidth={2} />
          </span>
          ContextPulse
        </span>
        <span className={`ft-state ft-state--${stateKey}`}>
          <span className={`ft-dot ft-dot--${stateKey}`} />
          {stateLabel}
        </span>
        <button type="button" className="ft-iconbtn" onClick={toggleMinimize} aria-label="Minimize timer" title="Minimize to pill">
          <Icon name="minimize" size={16} />
        </button>
      </div>

      {activeTimer ? (
        <div className="ft-body">
          <div className="ft-issue">
            <div className="ft-issue__row">
              <IssueSelect
                className="ft-select ft-select--issue"
                value={activeKey}
                options={activeSelectOptions}
                onChange={handleActiveSelectChange}
                disabled={working}
                ariaLabel="Switch the focus timer to another issue"
                title="Switch the focus timer to another issue"
              />
              <span className={`ft-mode ${activeTimer.mode === 'pomodoro' ? 'ft-mode--pomodoro' : ''}`}>
                {activeTimer.mode === 'pomodoro' ? `Pomodoro ${focusMinutes}/5` : 'Stopwatch'}
              </span>
            </div>
            <p className="ft-issue__summary" title={activeTimer.issueSummary || ''}>
              {activeTimer.issueSummary || 'Focused work'}
            </p>
          </div>

          {activeTimer.isBlocked ? (
            <div className="ft-blocker" role="alert">
              <Icon name="alert" size={14} />
              <span>
                <strong>Blocked</strong> by {primaryBlockers[0]?.key}
                {primaryBlockers[0]?.status?.name ? ` (${primaryBlockers[0].status.name})` : ''}
                {primaryBlockers.length > 1 ? ` +${primaryBlockers.length - 1} more` : ''}
              </span>
            </div>
          ) : null}

          {isComplete ? (
            <div className="ft-complete" role="status">
              <span className="ft-complete__icon">
                <Icon name="check" size={15} strokeWidth={2.2} />
              </span>
              <div className="ft-complete__text">
                <strong>Focus block complete!</strong>
                <span>
                  {breakRemainingMs > 0
                    ? `Take a 5-minute break — ${formatClock(breakRemainingMs)} left.`
                    : 'Break done — log the block or keep going.'}
                </span>
              </div>
            </div>
          ) : null}

          <div className="ft-clock-wrap">
            <div className={`ft-clock ${isRunning ? 'is-running' : ''}`} aria-live="off">
              {formatClock(liveElapsedMs)}
            </div>
            <div className="ft-clock-meta">
              {activeTimer.mode === 'pomodoro'
                ? isOvertime
                  ? `Overtime · past the ${focusMinutes}:00 block`
                  : isComplete
                    ? `${focusMinutes}-minute block complete`
                    : `of ${focusMinutes}:00${isRunning ? '' : ' · paused'}`
                : isRunning
                  ? `Focusing since ${formatTimeOfDay(activeTimer.currentSegmentStart || activeTimer.startedAt)}`
                  : 'Paused — resume when ready'}
            </div>
          </div>

          {activeTimer.mode === 'pomodoro' && targetMs ? (
            <div
              className={`ft-progress ${isComplete ? 'is-complete' : ''} ${isOvertime ? 'is-overtime' : ''}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct}
              aria-label="Pomodoro block progress"
            >
              <span className="ft-progress__fill" style={{ width: `${progressPct}%` }} />
            </div>
          ) : null}

          <div className="ft-controls">
            {isComplete ? (
              <>
                <button type="button" className="cp-btn cp-btn--primary ft-btn ft-btn--grow" onClick={onStop} disabled={working}>
                  {busy === 'stop' ? <Spinner size={14} /> : <Icon name="check" size={14} strokeWidth={2} />}
                  Stop &amp; Log {focusMinutes}m
                </button>
                <button type="button" className="cp-btn cp-btn--secondary ft-btn" onClick={onResume} disabled={working} title="Keep counting past the block as overtime">
                  {busy === 'resume' ? <Spinner size={14} /> : <Icon name="play" size={12} />}
                  Keep going
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`cp-btn ft-btn ft-btn--grow ${isRunning ? 'cp-btn--secondary' : 'cp-btn--primary'}`}
                  onClick={isRunning ? onPause : onResume}
                  disabled={working}
                >
                  {busy === 'pause' || busy === 'resume' ? (
                    <Spinner size={14} />
                  ) : (
                    <Icon name={isRunning ? 'pause' : 'play'} size={isRunning ? 14 : 12} />
                  )}
                  {isRunning ? 'Pause' : 'Resume'}
                </button>
                <button type="button" className="cp-btn cp-btn--secondary ft-btn" onClick={onStop} disabled={working}>
                  {busy === 'stop' ? <Spinner size={14} /> : <Icon name="stop" size={13} />}
                  Stop &amp; Log
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="ft-body">
          <div className="ft-idle-head">
            <span className="ft-idle-title">Start a focus session</span>
            <span className="ft-idle-sub">Pick an issue and a timer mode</span>
          </div>

          {tasksLoading ? (
            <div className="ft-idle-loading">
              <Skeleton width="100%" height={34} radius={6} />
              <Skeleton width="60%" height={30} radius={6} style={{ marginTop: 10 }} />
            </div>
          ) : tasksError ? (
            <div className="ft-idle-error" role="alert">
              <span>{tasksError}</span>
              <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={onRetryTasks}>
                Retry
              </button>
            </div>
          ) : idleSelectOptions.length === 0 ? (
            <div className="ft-idle-empty">
              <Icon name="info" size={15} />
              <span>No assigned issues found. Open any Jira issue and start the timer from its ContextPulse Focus panel.</span>
            </div>
          ) : (
            <>
              <label className="ft-label" htmlFor="ft-idle-issue">
                Issue
              </label>
              <IssueSelect
                id="ft-idle-issue"
                className="ft-select"
                value={selectedKey}
                options={idleSelectOptions}
                onChange={setSelectedKey}
                disabled={working}
              />

              <span className="ft-label">Mode</span>
              <div className="ft-segment" role="group" aria-label="Timer mode">
                <button
                  type="button"
                  className={`ft-segment__btn ${idleMode === 'stopwatch' ? 'is-active' : ''}`}
                  onClick={() => setIdleMode('stopwatch')}
                  aria-pressed={idleMode === 'stopwatch'}
                  disabled={working}
                >
                  <Icon name="clock" size={13} />
                  Stopwatch
                </button>
                <button
                  type="button"
                  className={`ft-segment__btn ${idleMode === 'pomodoro' ? 'is-active' : ''}`}
                  onClick={() => setIdleMode('pomodoro')}
                  aria-pressed={idleMode === 'pomodoro'}
                  disabled={working}
                >
                  <Icon name="target" size={13} />
                  Pomodoro 25/5
                </button>
              </div>

              <button
                type="button"
                className="cp-btn cp-btn--primary ft-btn ft-btn--start"
                onClick={() => selectedKey && onStart(selectedKey, idleMode, 25)}
                disabled={working || !selectedKey}
              >
                {busy.startsWith('start:') ? <Spinner size={14} /> : <Icon name="play" size={12} />}
                {busy.startsWith('start:') ? 'Starting…' : 'Start Focus'}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
