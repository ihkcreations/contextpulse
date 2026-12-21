import React, { useEffect } from 'react';
import Icon from './Icons';
import { IssueKey } from './ui';
import WorklogDraftForm from './WorklogDraftForm';

/**
 * Inline modal overlay for reviewing the auto-generated worklog draft after
 * the user clicks "Stop & Log" in the Focus Workspace.
 */
export default function WorklogDraftModal({ session, busy, onSubmit, onSkip, onCancel }) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  if (!session) return null;

  return (
    <div
      className="cp-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div className="cp-dialog cp-dialog--worklog" role="dialog" aria-modal="true" aria-labelledby="cp-worklog-title">
        <div className="cp-dialog__head">
          <span className="cp-dialog__icon cp-dialog__icon--brand">
            <Icon name="sparkle" size={18} />
          </span>
          <div className="cp-dialog__headtext">
            <h2 id="cp-worklog-title" className="cp-dialog__title">
              Review worklog draft
            </h2>
            <p className="cp-dialog__subtitle">
              <IssueKey>{session.issueKey}</IssueKey>
              <span>Draft generated from the issue&apos;s latest status, comments and linked blockers.</span>
            </p>
          </div>
          <button type="button" className="cp-iconbtn" onClick={onCancel} aria-label="Close worklog draft" disabled={busy}>
            <Icon name="close" size={14} />
          </button>
        </div>
        <WorklogDraftForm
          session={session}
          variant="modal"
          busy={busy}
          onSubmit={onSubmit}
          onSkip={onSkip}
          onCancel={onCancel}
        />
      </div>
    </div>
  );
}
