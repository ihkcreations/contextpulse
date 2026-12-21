import React, { useState } from 'react';
import Icon from './Icons';
import { Spinner } from './ui';

/**
 * Privacy and team sharing. States plainly what is stored, who can see it, and
 * gives the user the two controls that matter: opt in to aggregate team
 * numbers, and delete everything. Deleting uses an inline two-step confirm,
 * never a browser dialog.
 */
export default function PrivacyCard({ sharing, sharingBusy, onToggleSharing, onDelete, deleting }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <section className="cp-card pv-card" aria-labelledby="pv-title">
      <h2 id="pv-title" className="cp-card__title">
        <Icon name="shield" size={16} />
        Your data
      </h2>
      <p className="pv-text">
        Sessions, switches and daily totals are stored in this app&apos;s Forge storage under your account and shown only
        to you. Daily totals are kept for 35 days. Nothing leaves Atlassian.
      </p>

      <label className="pv-toggle">
        <input
          type="checkbox"
          checked={Boolean(sharing)}
          disabled={sharingBusy}
          onChange={(event) => onToggleSharing(event.target.checked)}
        />
        <span>
          <strong>Share anonymous totals with my team</strong>
          <small>
            Adds daily focus time, switch counts, the reasons you tag and the keys of issues that blocked you
            to the team view. Never your name or session details. You only see the team view while sharing.
          </small>
        </span>
        {sharingBusy ? <Spinner size={13} /> : null}
      </label>

      {confirming ? (
        <div className="pv-confirm" role="alert">
          <p>Delete all of your ContextPulse data? This removes your timer, sessions, trend and sharing choice. It cannot be undone.</p>
          <div className="pv-confirm__actions">
            <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={() => setConfirming(false)} disabled={deleting}>
              Keep my data
            </button>
            <button
              type="button"
              className="cp-btn cp-btn--danger cp-btn--sm"
              disabled={deleting}
              onClick={async () => {
                await onDelete();
                setConfirming(false);
              }}
            >
              {deleting ? <Spinner size={13} /> : null}
              Delete everything
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="cp-btn cp-btn--subtle cp-btn--sm pv-delete" onClick={() => setConfirming(true)}>
          Delete my data
        </button>
      )}
    </section>
  );
}
