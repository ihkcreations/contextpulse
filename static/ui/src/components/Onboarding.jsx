import React, { useEffect, useRef, useState } from 'react';
import EmptyArt from './EmptyArt';
import Icon from './Icons';

const STEPS = [
  {
    key: 'what',
    art: 'sessions',
    eyebrow: 'Welcome to ContextPulse',
    title: 'One timer for the Jira issue you are working on',
    body: 'Start focus on an assigned issue and ContextPulse times it, keeps the issue in context and turns the session into a worklog.',
    points: [
      ['bolt', 'Works on the issues assigned to you'],
      ['shield', 'Runs inside Jira, with no external servers or AI service'],
      ['logcheck', 'Nothing is written to Jira until you confirm'],
    ],
  },
  {
    key: 'context',
    art: 'path',
    eyebrow: 'Stay in context',
    title: 'Blockers and task switches become visible',
    body: 'If an issue is blocked, you see it before the clock starts. When you move to another issue, one tap records why.',
    points: [
      ['shieldban', 'Blockers come from Jira issue links'],
      ['shuffle', 'Only timers started here are counted, not Slack, email or meetings'],
      ['eye', 'Focus Health is a rough guide, not a score'],
    ],
  },
  {
    key: 'progress',
    art: 'goals',
    eyebrow: 'Make it a habit',
    title: 'Build a streak and earn titles',
    body: 'Set a daily goal, keep a streak and level up from Spark to Focus Legend. Your data is private to you; the team view is opt-in and shows totals only.',
    points: [
      ['target', 'A daily goal you choose'],
      ['flame', 'Streaks that skip rest days'],
      ['trophy', 'Achievements such as Deep Diver and Clean Slate'],
    ],
  },
];

/** Welcome dialog with illustrations. "Show me around" hands over to the driver.js tour on the real UI. */
export default function Onboarding({ onTour, onSkip }) {
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;
  const nextRef = useRef(null);

  useEffect(() => {
    nextRef.current?.focus();
  }, [index]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onSkip();
      if (event.key === 'ArrowRight' && !last) setIndex((i) => i + 1);
      if (event.key === 'ArrowLeft' && index > 0) setIndex((i) => i - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, last, onSkip]);

  return (
    <div className="ob-backdrop" role="presentation">
      <section className="ob-card" role="dialog" aria-modal="true" aria-labelledby="ob-title">
        <div className="ob-card__body">
          <div className="ob-copy">
            <div className="ob-eyebrow">{step.eyebrow}</div>
            <h2 id="ob-title" className="ob-title">{step.title}</h2>
            <p className="ob-text">{step.body}</p>
            <ul className="ob-points">
              {step.points.map(([icon, text]) => (
                <li key={text}>
                  <span className="ob-points__ico"><Icon name={icon} size={15} /></span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="ob-visual" aria-hidden="true">
            <EmptyArt key={step.key} name={step.art} size={280} />
          </div>
        </div>
        <footer className="ob-footer">
          <div className="ob-dots" role="group" aria-label={`Step ${index + 1} of ${STEPS.length}`}>
            {STEPS.map((item, i) => (
              <button
                key={item.key}
                type="button"
                className={`ob-dotbtn ${i === index ? 'is-active' : ''}`}
                aria-label={`Go to step ${i + 1}`}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
          <div className="ob-actions">
            <button type="button" className="cp-btn cp-btn--ghost" onClick={onSkip}>
              Skip
            </button>
            {index > 0 ? (
              <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setIndex(index - 1)}>
                Back
              </button>
            ) : null}
            {last ? (
              <button ref={nextRef} type="button" className="cp-btn cp-btn--primary" onClick={onTour}>
                <Icon name="compass" size={15} />
                Show me around
              </button>
            ) : (
              <button ref={nextRef} type="button" className="cp-btn cp-btn--primary" onClick={() => setIndex(index + 1)}>
                Next
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
}
