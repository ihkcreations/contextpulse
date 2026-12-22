import React from 'react';
import EmptyArt from './EmptyArt';
import Icon from './Icons';
import Logo from './Logo';
import { healthTone } from '../utils/format';

export function Spinner({ size = 14, className = '' }) {
  return <span className={`cp-spinner ${className}`} style={{ width: size, height: size }} aria-hidden="true" />;
}

/** Jira-style issue key pill. */
export function IssueKey({ children, tone = 'blue', title, className = '' }) {
  return (
    <span className={`cp-key cp-key--${tone} ${className}`} title={title}>
      {children}
    </span>
  );
}

/** Atlassian-style lozenge for statuses, priorities and blockers. */
export function Lozenge({ tone = 'neutral', children, title, icon, className = '' }) {
  return (
    <span className={`cp-lozenge cp-lozenge--${tone} ${className}`} title={title}>
      {icon ? <Icon name={icon} size={11} strokeWidth={2} /> : null}
      {children}
    </span>
  );
}

export function Skeleton({ width = '100%', height = 14, radius = 4, className = '', style }) {
  return (
    <span
      className={`cp-skeleton ${className}`}
      style={{ width, height, borderRadius: radius, ...style }}
      aria-hidden="true"
    />
  );
}

export function EmptyState({ icon = 'info', art, title, children, action, compact = false }) {
  return (
    <div className={`cp-empty ${compact ? 'cp-empty--compact' : ''} ${art ? 'cp-empty--art' : ''}`}>
      {art ? (
        <EmptyArt name={art} size={compact ? 120 : 160} />
      ) : (
        <span className="cp-empty__icon">
          <Icon name={icon} size={compact ? 18 : 22} />
        </span>
      )}
      <div className="cp-empty__body">
        {title ? <div className="cp-empty__title">{title}</div> : null}
        {children ? <div className="cp-empty__text">{children}</div> : null}
      </div>
      {action ? <div className="cp-empty__action">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({ message, onRetry, retryLabel = 'Retry', title = 'Something went wrong' }) {
  return (
    <div className="cp-errorbanner" role="alert">
      <span className="cp-errorbanner__icon">
        <Icon name="alert" size={16} />
      </span>
      <div className="cp-errorbanner__body">
        <strong>{title}</strong>
        <span>{message}</span>
      </div>
      {onRetry ? (
        <button type="button" className="cp-btn cp-btn--secondary cp-btn--sm" onClick={onRetry}>
          <Icon name="refresh" size={13} />
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}

export function InfoBanner({ tone = 'info', icon = 'info', title, children, onAction, actionLabel }) {
  return (
    <div className={`cp-infobanner cp-infobanner--${tone}`} role="status">
      <span className="cp-infobanner__icon">
        <Icon name={icon} size={15} />
      </span>
      <div className="cp-infobanner__body">
        {title ? <strong>{title}</strong> : null}
        <span>{children}</span>
      </div>
      {onAction ? (
        <button type="button" className="cp-btn cp-btn--subtle cp-btn--sm" onClick={onAction}>
          {actionLabel || 'Dismiss'}
        </button>
      ) : null}
    </div>
  );
}

export function FocusHealthPill({ health, compact = false }) {
  const level = health?.level || 'steady';
  const label = health?.label || 'Steady';
  const count = Number(health?.count) || 0;
  return (
    <span
      className={`cp-health cp-health--${healthTone(level)} ${compact ? 'cp-health--compact' : ''}`}
      title={health?.message || 'Context switches in the last 60 minutes'}
    >
      <span className="cp-health__dot" />
      <span className="cp-health__label">{label}</span>
      {compact ? null : <span className="cp-health__meta">{count} switch{count === 1 ? '' : 'es'}/hr</span>}
    </span>
  );
}

/** Centered boot loader shown while view.getContext() resolves. */
export function PulseLoader({ label = 'Loading ContextPulse...' }) {
  return (
    <div className="cp-boot">
      <span className="cp-boot__mark">
        <Logo size={44} />
      </span>
      <span className="cp-boot__label">{label}</span>
    </div>
  );
}
