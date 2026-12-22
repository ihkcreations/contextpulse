import React from 'react';
import EmptyArt from './EmptyArt';
import Icon from './Icons';

const GROUPS = [
  {
    title: 'Understand your day',
    items: [
      ['timer', 'blue', 'What did I spend time on today?'],
      ['chart', 'blue', 'How did my focus change this week?'],
      ['calendar', 'blue', 'Plan my day around my assigned issues'],
    ],
  },
  {
    title: 'Get unblocked',
    items: [
      ['shieldban', 'red', 'Am I working on any blocked issues?'],
      ['compass', 'red', 'Make a plan to unblock my blocked issues'],
      ['users', 'red', 'Nudge whoever is blocking my current issue'],
    ],
  },
  {
    title: 'Decide and hand off',
    items: [
      ['target', 'green', 'Which assigned issue should I focus on next?'],
      ['plus', 'green', 'Create a task to update the onboarding docs'],
      ['logcheck', 'green', 'Post a handoff note on my current issue'],
    ],
  },
];

/** Dedicated Coach page: a clear entry to the Rovo agent with ready-made prompts. */
export default function CoachPage({ onOpenCoach, coachNote }) {
  return (
    <div className="co">
      <section className="cp-card co-hero">
        <div className="co-hero__copy">
          <span className="co-badge"><Icon name="sparkle" size={13} />Rovo agent</span>
          <h2 className="co-title">ContextPulse Coach</h2>
          <p className="co-text">
            Ask in plain language. The Coach reads your live timer, focus sessions, blockers and assigned issues, then answers
            with what it finds. It only changes Jira, for example creating a task or posting a comment, when you ask it to.
          </p>
          <div className="co-hero__actions">
            <button type="button" className="cp-btn cp-btn--primary" onClick={() => onOpenCoach()}>
              <Icon name="sparkle" size={14} />
              Open the Coach
            </button>
            <span className="co-meta">Opens in the Rovo chat panel</span>
          </div>
          {coachNote ? (
            <p className="coach-card__note" role="status">
              <Icon name="info" size={14} />
              <span>{coachNote}</span>
            </p>
          ) : null}
        </div>
        <div className="co-hero__art" aria-hidden="true">
          <EmptyArt name="sessions" size={200} />
        </div>
      </section>

      {GROUPS.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3 className="co-group">{group.title}</h3>
          <ul className="co-grid">
            {group.items.map(([icon, tone, prompt]) => (
              <li key={prompt}>
                <button type="button" className="co-prompt" onClick={() => onOpenCoach(prompt)} title="Open the Coach with this question">
                  <span className={`td-ico td-ico--${tone}`}><Icon name={icon} size={16} /></span>
                  <span className="co-prompt__text">{prompt}</span>
                  <Icon name="external" size={14} className="co-prompt__go" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
