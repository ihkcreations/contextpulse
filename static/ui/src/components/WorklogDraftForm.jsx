import React, { useMemo, useState } from 'react';
import Icon from './Icons';
import { IssueKey, Lozenge, Spinner } from './ui';
import {
  formatDuration,
  formatDurationPrecise,
  formatTimeOfDay,
  pluralize,
  statusLozengeTone,
  truncate,
} from '../utils/format';

const QUICK_MINUTES = [15, 25, 30, 45, 60];
const MAX_MINUTES = 1440;

/**
 * Editable smart worklog draft. Shared by:
 *  - WorklogDraftModal (Focus Workspace overlay after Stop & Log)
 *  - IssueContextPanel (inline review card after Stop & Log)
 *
 * The draft comment is generated on the backend from live Jira context
 * (status, summary, newest comment, unresolved blockers). Nothing is sent to
 * Jira until the user confirms here.
 */
export default function WorklogDraftForm({ session, variant = 'modal', onSubmit, onSkip, onCancel, busy = false }) {
  const initialMinutes = useMemo(() => {
    const seconds = Number(session?.worklog?.timeSpentSeconds) || Number(session?.loggedSeconds) || 60;
    return String(Math.max(1, Math.round(seconds / 60)));
  }, [session]);

  const [minutes, setMinutes] = useState(initialMinutes);
  const [comment, setComment] = useState(session?.draftComment || session?.comment || '');
  const [submitting, setSubmitting] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [error, setError] = useState('');

  const parsedMinutes = Number(minutes);
  let validationError = '';
  if (minutes === '' || !Number.isFinite(parsedMinutes)) {
    validationError = 'Enter how many minutes to log.';
  } else if (parsedMinutes < 1) {
    validationError = 'Jira worklogs must be at least 1 minute.';
  } else if (parsedMinutes > MAX_MINUTES) {
    validationError = 'A single worklog cannot exceed 24 hours (1440 minutes).';
  }

  const seconds = validationError ? 0 : Math.max(60, Math.round(parsedMinutes * 60));
  const rawDurationMs = Number(session?.durationMs) || 0;
  // "Rounded up" only applies while the value still equals the automatic
  // whole-minute rounding of the actual focus time (min 1 minute).
  const autoRoundedSeconds = Math.min(86400, Math.max(60, Math.ceil(rawDurationMs / 60000) * 60));
  const roundedUp = rawDurationMs > 0 && seconds === autoRoundedSeconds && autoRoundedSeconds * 1000 > rawDurationMs + 1000;
  const effectiveComment = comment.trim();
  const finalComment = effectiveComment || session?.draftComment || '';

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (submitting || busy) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await onSubmit({
        sessionId: session.id,
        comment: finalComment,
        timeSpentSeconds: seconds,
      });
      if (res && res.ok === false) {
        setError(res.error || 'Could not log the worklog to Jira. Please try again.');
      }
    } catch (err) {
      setError(err?.message || 'Could not log the worklog to Jira. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    if (skipping || submitting || busy) return;
    setSkipping(true);
    setError('');
    try {
      const res = await onSkip(session.id);
      if (res && res.ok === false) {
        setError(res.error || 'Could not skip this session.');
      }
    } finally {
      setSkipping(false);
    }
  };

  const working = submitting || skipping || busy;
  const blockers = session?.blockedBy || [];

  return (
    <form className={`wl-form wl-form--${variant}`} onSubmit={handleSubmit} noValidate>
      <div className="wl-context">
        <div className="wl-context__top">
          <IssueKey>{session.issueKey}</IssueKey>
          <span className="wl-context__summary">{truncate(session.issueSummary || '', 70)}</span>
        </div>
        <div className="wl-context__meta">
          <span>
            {formatDuration(session.durationMs)} focus · {formatTimeOfDay(session.startedAt)}–{formatTimeOfDay(session.endedAt)}
          </span>
          <span className="wl-context__dot">·</span>
          <span>{session.mode === 'pomodoro' ? `Pomodoro ${session.focusMinutes || 25}/5` : 'Stopwatch'}</span>
          {session.issueStatus?.name ? (
            <>
              <span className="wl-context__dot">·</span>
              <Lozenge tone={statusLozengeTone(session.issueStatus?.categoryKey)}>{session.issueStatus.name}</Lozenge>
            </>
          ) : null}
        </div>
        {session.wasBlocked || (Number(session.switchesInLastHour) || 0) >= 2 ? (
          <div className="wl-context__tags">
            {session.wasBlocked ? (
              <Lozenge tone="red" icon="alert">
                Started while blocked{blockers.length ? ` (${blockers.map((b) => b.key).join(', ')})` : ''}
              </Lozenge>
            ) : null}
            {(Number(session.switchesInLastHour) || 0) >= 2 ? (
              <Lozenge tone="amber" icon="refresh">
                {pluralize(Number(session.switchesInLastHour), 'switch', 'switches')} in the last hour
              </Lozenge>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="wl-field">
        <label className="wl-label" htmlFor={`wl-minutes-${session.id}`}>
          Time to log
        </label>
        <div className="wl-time">
          <div className={`wl-time__input ${validationError ? 'has-error' : ''}`}>
            <input
              id={`wl-minutes-${session.id}`}
              type="number"
              inputMode="decimal"
              min="1"
              max={MAX_MINUTES}
              step="1"
              value={minutes}
              onChange={(event) => {
                setMinutes(event.target.value);
                setError('');
              }}
              disabled={working}
              aria-invalid={validationError ? 'true' : 'false'}
              aria-describedby={`wl-time-hint-${session.id}`}
            />
            <span className="wl-time__suffix">min</span>
          </div>
          <div className="wl-quick" role="group" aria-label="Quick time presets">
            {QUICK_MINUTES.map((value) => (
              <button
                key={value}
                type="button"
                className={`wl-quick__chip ${String(value) === minutes ? 'is-active' : ''}`}
                onClick={() => {
                  setMinutes(String(value));
                  setError('');
                }}
                disabled={working}
              >
                {value}m
              </button>
            ))}
          </div>
        </div>
        <p className="wl-hint" id={`wl-time-hint-${session.id}`}>
          {validationError ? (
            <span className="wl-hint--error">{validationError}</span>
          ) : roundedUp ? (
            <>
              Rounded up from {formatDurationPrecise(rawDurationMs)} to {formatDuration(seconds * 1000)} — Jira logs{' '}
              <strong>{seconds.toLocaleString()} seconds</strong> ({formatDurationPrecise(rawDurationMs)} actual, minimum 1
              minute).
            </>
          ) : (
            <>
              Jira will record <strong>{formatDuration(seconds * 1000)}</strong> ({seconds.toLocaleString()} seconds) on{' '}
              {session.issueKey}.
            </>
          )}
        </p>
      </div>

      <div className="wl-field">
        <div className="wl-label-row">
          <label className="wl-label" htmlFor={`wl-comment-${session.id}`}>
            Worklog comment
          </label>
          <span className="wl-label-note">Auto-drafted from live Jira context · editable</span>
        </div>
        <textarea
          id={`wl-comment-${session.id}`}
          className="wl-textarea"
          rows={variant === 'modal' ? 5 : 4}
          maxLength={2000}
          value={comment}
          onChange={(event) => {
            setComment(event.target.value);
            setError('');
          }}
          disabled={working}
          placeholder={session.draftComment || 'Describe what you worked on...'}
        />
        <div className="wl-textarea-meta">
          <span className="wl-hint">
            {effectiveComment
              ? 'This text is sent to Jira as an Atlassian Document Format (ADF) comment.'
              : 'Comment is empty — the generated draft will be used.'}
          </span>
          <span className="wl-counter">{comment.length}/2000</span>
        </div>
      </div>

      {error ? (
        <div className="wl-error" role="alert">
          <Icon name="alert" size={15} />
          <span>{error}</span>
        </div>
      ) : null}

      {variant === 'modal' ? (
        <div className="wl-actions">
          <div className="wl-actions__left">
            <button type="button" className="cp-btn cp-btn--subtle" onClick={handleSkip} disabled={working}>
              {skipping ? <Spinner size={13} /> : null}
              Don&apos;t log this session
            </button>
          </div>
          <div className="wl-actions__right">
            <button type="button" className="cp-btn cp-btn--secondary" onClick={onCancel} disabled={working}>
              Review later
            </button>
            <button type="submit" className="cp-btn cp-btn--primary" disabled={working || Boolean(validationError)}>
              {submitting ? <Spinner size={13} /> : <Icon name="check" size={14} strokeWidth={2} />}
              {submitting ? 'Logging to Jira…' : `Log Worklog to ${session.issueKey}`}
            </button>
          </div>
        </div>
      ) : (
        <div className="wl-actions wl-actions--inline">
          <button type="button" className="cp-btn cp-btn--subtle cp-btn--sm" onClick={handleSkip} disabled={working}>
            {skipping ? <Spinner size={12} /> : null}
            Skip logging
          </button>
          <button type="submit" className="cp-btn cp-btn--primary" disabled={working || Boolean(validationError)}>
            {submitting ? <Spinner size={13} /> : <Icon name="check" size={14} strokeWidth={2} />}
            {submitting ? 'Logging…' : `Log Worklog to ${session.issueKey}`}
          </button>
        </div>
      )}
      {variant === 'modal' ? (
        <p className="wl-footnote">
          Nothing is logged until you confirm. &ldquo;Review later&rdquo; keeps this session under Recent Focus Sessions as
          pending review.
        </p>
      ) : null}
    </form>
  );
}
