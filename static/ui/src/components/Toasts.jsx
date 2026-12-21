import React from 'react';
import Icon from './Icons';

const TONE_ICON = {
  success: 'check',
  error: 'alert',
  warning: 'alert',
  info: 'info',
};

/** In-app toast stack (bottom-left so it never collides with the floating timer). */
export default function Toasts({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;
  return (
    <div className="cp-toasts" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`cp-toast cp-toast--${toast.tone}`} role="status">
          <span className="cp-toast__icon">
            <Icon name={TONE_ICON[toast.tone] || 'info'} size={15} strokeWidth={2} />
          </span>
          <div className="cp-toast__body">
            {toast.title ? <div className="cp-toast__title">{toast.title}</div> : null}
            <div className="cp-toast__message">{toast.message}</div>
          </div>
          <button
            type="button"
            className="cp-toast__close"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
          >
            <Icon name="close" size={12} strokeWidth={2} />
          </button>
        </div>
      ))}
    </div>
  );
}
