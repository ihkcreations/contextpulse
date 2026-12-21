import React, { useEffect } from 'react';
import Icon from './Icons';
import { IssueKey, Lozenge, Spinner } from './ui';
import { statusLozengeTone, truncate } from '../utils/format';

/**
 * Shown before a timer is started on an issue that has unresolved
 * "is blocked by" links. The user can cancel, focus the best unblocked
 * suggestion instead, or explicitly start anyway.
 */
export default function BlockerConfirmDialog({ prompt, busy, onCancel, onConfirm, onPickSuggestion }) {
  const { issue, mode = 'stopwatch', focusMinutes = 25, suggestion } = prompt || {};

  useEffect(() => {
    if (!issue) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [issue, busy, onCancel]);

  if (!issue) return null;
  const blockers = issue.blockedBy || [];
  const modeLabel = mode === 'pomodoro' ? `Pomodoro ${focusMinutes} min` : 'Stopwatch';

  return (
    <div
      className="cp-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div className="cp-dialog cp-dialog--blocker" role="alertdialog" aria-modal="true" aria-labelledby="cp-blocker-title">
        <div className="cp-dialog__head">
          <span className="cp-dialog__icon cp-dialog__icon--danger">
            <Icon name="alert" size={20} />
          </span>
          <div className="cp-dialog__headtext">
            <h2 id="cp-blocker-title" className="cp-dialog__title">
              {issue.key} is blocked
            </h2>
            <p className="cp-dialog__subtitle">{issue.summary}</p>
          </div>
          <button type="button" className="cp-iconbtn" onClick={onCancel} aria-label="Close" disabled={busy}>
            <Icon name="close" size={14} />
          </button>
        </div>

        <p className="cp-dialog__text">
          This issue has unresolved <strong>&ldquo;is blocked by&rdquo;</strong> links. Starting a {modeLabel} timer now
          could burn focus time on work you cannot finish yet.
        </p>

        <ul className="cp-blockerlist">
          {blockers.map((blocker) => (
            <li key={blocker.key}>
              <IssueKey tone="red">{blocker.key}</IssueKey>
              <span className="cp-blockerlist__summary">{truncate(blocker.summary || 'Linked blocker', 64)}</span>
              <Lozenge tone={statusLozengeTone(blocker.status?.categoryKey)}>{blocker.status?.name || 'Unresolved'}</Lozenge>
            </li>
          ))}
        </ul>

        <div className="cp-dialog__actions">
          <button type="button" className="cp-btn cp-btn--secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <div className="cp-dialog__actions-right">
            {suggestion && onPickSuggestion ? (
              <button type="button" className="cp-btn cp-btn--primary" onClick={onPickSuggestion} disabled={busy}>
                <Icon name="target" size={14} />
                Focus {suggestion.key} instead
              </button>
            ) : null}
            <button type="button" className="cp-btn cp-btn--danger" onClick={onConfirm} disabled={busy}>
              {busy ? <Spinner size={13} /> : <Icon name="play" size={12} />}
              Start anyway
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
