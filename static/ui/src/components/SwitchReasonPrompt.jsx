import React, { useEffect } from 'react';
import Icon from './Icons';

export const SWITCH_REASONS = [
  { id: 'interruption', label: 'Interrupted' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'priority', label: 'Priority changed' },
  { id: 'finished', label: 'Finished the task' },
];

const AUTO_DISMISS_MS = 15000;

/**
 * Non-blocking prompt shown after the user switches issues. One tap records
 * why; ignoring it is fine and counts as "no reason given". Never a modal, so
 * it cannot get in the way of the work it is asking about.
 */
export default function SwitchReasonPrompt({ prompt, busy, onPick, onDismiss }) {
  useEffect(() => {
    if (!prompt) return undefined;
    const timer = setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [prompt, onDismiss]);

  if (!prompt) return null;
  return (
    <div className="sr-prompt" role="group" aria-label="Why did you switch?">
      <div className="sr-prompt__text">
        <strong>Why did you switch?</strong>
        <span>
          {prompt.fromKey} to {prompt.toKey}. Optional, and it only feeds your own trend.
        </span>
      </div>
      <div className="sr-prompt__options">
        {SWITCH_REASONS.map((reason) => (
          <button
            key={reason.id}
            type="button"
            className="sr-chip"
            disabled={busy}
            onClick={() => onPick(reason.id)}
          >
            {reason.label}
          </button>
        ))}
      </div>
      <button type="button" className="sr-prompt__close" onClick={onDismiss} aria-label="Skip this question">
        <Icon name="close" size={12} strokeWidth={2} />
      </button>
    </div>
  );
}
