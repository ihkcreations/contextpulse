import React from 'react';
import Icon from './Icons';
import { EmptyState, Skeleton, Spinner } from './ui';
import { formatDuration } from '../utils/format';

const ACHIEVEMENT_ICONS = {
  'first-spark': 'bolt',
  'warming-up': 'flame',
  'week-of-flow': 'calendar',
  'deep-diver': 'dive',
  'clean-slate': 'shield',
  'self-aware': 'eye',
};

const STATUS_LABEL = { met: 'goal met', missed: 'missed', rest: 'rest day', today: 'today' };

function Legend() {
  return (
    <ul className="pg-legend" aria-label="Legend">
      <li><i className="pg-dot pg-dot--met" />Goal met</li>
      <li><i className="pg-dot pg-dot--missed" />Missed</li>
      <li><i className="pg-dot pg-dot--rest" />Rest day</li>
      <li><i className="pg-dot pg-dot--today" />Today</li>
    </ul>
  );
}

export default function Progress({ progress, loading, error, onStartFocus, onSeed, seedBusy, onRetry, todayFocusMs = 0 }) {
  if (loading && !progress) {
    return (
      <div className="pg">
        <div className="cp-card pg-card"><Skeleton width={180} height={16} /><Skeleton width="100%" height={40} style={{ marginTop: 20 }} /></div>
        <div className="pg-row">{[0, 1, 2].map((i) => <div key={i} className="cp-card pg-card"><Skeleton width={120} height={14} /><Skeleton width={90} height={28} style={{ marginTop: 14 }} /></div>)}</div>
      </div>
    );
  }
  if (error && !progress) {
    return (
      <div className="cp-card pg-card">
        <EmptyState
          compact
          icon="alert"
          title="Could not load your progress"
          action={<button type="button" className="cp-btn cp-btn--secondary" onClick={onRetry}>Try again</button>}
        >
          {error}
        </EmptyState>
      </div>
    );
  }
  if (!progress) return null;

  if (progress.isEmpty && todayFocusMs === 0) {
    return (
      <div className="cp-card pg-card pg-empty">
        <EmptyState
          art="goals"
          title="Your streak starts with one session"
          action={
            <>
              <button type="button" className="cp-btn cp-btn--primary" onClick={onStartFocus}>
                <Icon name="play" size={12} />
                Start a focus session
              </button>
              <button type="button" className="cp-btn cp-btn--secondary" onClick={onSeed} disabled={seedBusy}>
                {seedBusy ? <Spinner size={13} /> : null}
                Preview with sample data
              </button>
            </>
          }
        >
          Hit your daily goal to build a streak, earn points and unlock titles from Spark to Focus Legend.
        </EmptyState>
      </div>
    );
  }

  const { streak, level, days, achievements, unlockedCount, goalMinutes, points, weekMs } = progress;
  const pct = Math.min(100, Math.round((level.pointsIntoLevel / level.pointsForLevel) * 100));

  return (
    <div className="pg">
      <section className="cp-card pg-card" aria-labelledby="pg-cons">
        <header className="pg-head">
          <h2 id="pg-cons" className="pg-h2">Two-week consistency</h2>
          <Legend />
        </header>
        <ol className="pg-days">
          {days.map((d) => (
            <li key={d.day} className="pg-day">
              <span
                className={`pg-dot pg-dot--${d.status} ${d.met && d.status === 'today' ? 'is-met' : ''}`}
                role="img"
                aria-label={`${d.day}: ${STATUS_LABEL[d.status]}${d.focusMs ? `, ${formatDuration(d.focusMs)} focused` : ''}`}
                title={`${d.day} · ${d.focusMs ? formatDuration(d.focusMs) : 'no focus'}`}
              />
              <span className={`pg-day__n ${d.status === 'today' ? 'is-today' : ''}`}>{d.label}</span>
            </li>
          ))}
        </ol>
        <p className="pg-note">
          Daily goal: {goalMinutes} min. Rest days (weekends with no timer) do not break a streak.
          {progress.hasSample ? ' Includes sample data.' : ''}
        </p>
      </section>

      <div className="pg-row">
        <article className="cp-card pg-card pg-stat">
          <div className="td-card__title"><span className="td-ico td-ico--amber"><Icon name="flame" size={16} /></span>Current streak</div>
          <div className="pg-stat__value"><strong>{streak.current}</strong><span>{streak.current === 1 ? 'day' : 'days'}</span></div>
          <div className="pg-stat__sub">Best {streak.best} {streak.best === 1 ? 'day' : 'days'}</div>
        </article>
        <article className="cp-card pg-card pg-stat">
          <div className="td-card__title"><span className="td-ico td-ico--blue"><Icon name="timer" size={16} /></span>Last 7 days</div>
          <div className="pg-stat__value"><strong>{formatDuration(weekMs)}</strong><span>focused</span></div>
          <div className="pg-stat__sub">{points} points earned in total</div>
        </article>
        <article className="cp-card pg-card pg-stat">
          <div className="td-card__title"><span className="td-ico td-ico--purple"><Icon name="trophy" size={16} /></span>Level {level.level}</div>
          <div className="pg-stat__value"><strong className="pg-title">{level.title}</strong></div>
          <div className="pg-bar" role="img" aria-label={`${level.pointsIntoLevel} of ${level.pointsForLevel} points to the next level`}>
            <span style={{ width: `${pct}%` }} />
          </div>
          <div className="pg-stat__sub">{level.pointsIntoLevel} / {level.pointsForLevel} points to {level.nextTitle}</div>
        </article>
      </div>

      <section aria-labelledby="pg-ach">
        <header className="pg-head pg-head--plain">
          <h2 id="pg-ach" className="pg-h2">Achievements</h2>
          <span className="pg-muted">{unlockedCount} of {achievements.length} unlocked</span>
        </header>
        <ul className="pg-ach">
          {achievements.map((a) => (
            <li key={a.id} className={`pg-ach__item ${a.earned ? 'is-earned' : 'is-locked'}`}>
              <span className="pg-ach__ico">
                <Icon name={a.earned ? ACHIEVEMENT_ICONS[a.id] || 'check' : 'lock'} size={20} />
              </span>
              <span className="pg-ach__text">
                <strong>{a.title}</strong>
                <span>{a.description}{a.sample ? ' (sample data)' : ''}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <p className="pg-foot">
        Based on timers you start in ContextPulse. Points reward using the timer and keeping your goal, not the quality of
        your work. Private to you.
      </p>
    </div>
  );
}
