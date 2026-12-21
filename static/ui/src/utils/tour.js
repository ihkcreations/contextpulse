import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';

/**
 * Guided product tour with driver.js (bundled locally, no network).
 * Steps whose target is not on screen are skipped so the tour never breaks.
 */
const STEPS = [
  {
    element: '[data-tour="tabs"]',
    popover: {
      title: 'Six tabs, one workspace',
      description:
        'Today is where you work. Sessions holds worklog drafts, Trends shows your week, Progress tracks streaks and titles, Team is opt-in, and Settings has your goal and privacy.',
      side: 'bottom',
      align: 'start',
    },
  },
  {
    element: '[data-tour="now"]',
    popover: {
      title: 'Your timer',
      description:
        'Whatever you are focusing on shows here with a live clock. Pause, stop and log, or note an interruption without leaving the page.',
      side: 'bottom',
      align: 'start',
    },
  },
  {
    element: '[data-tour="goal"]',
    popover: {
      title: 'Daily goal',
      description: 'The ring fills as you focus. Hit your goal on consecutive days to build a streak.',
      side: 'left',
      align: 'start',
    },
  },
  {
    element: '[data-tour="stats"]',
    popover: {
      title: 'Context switches and blockers',
      description:
        'See how often you changed issues in the last hour, how many times you started a blocked issue, and how much time is logged to Jira.',
      side: 'top',
      align: 'center',
    },
  },
  {
    element: '[data-tour="queue"]',
    popover: {
      title: 'Your assigned issues',
      description:
        'Press play on any row to start focusing. Blocked issues are flagged before the clock starts, so you can pick one that is ready.',
      side: 'top',
      align: 'start',
    },
  },
  {
    element: '#ws-tab-progress',
    popover: {
      title: 'Streaks, points and titles',
      description: 'Progress turns steady focus into a streak, points, levels from Spark to Focus Legend, and achievements.',
      side: 'bottom',
      align: 'start',
    },
  },
  {
    element: '[data-tour="coach"]',
    popover: {
      title: 'Ask the Coach',
      description: 'Ask in plain language what to work on next, what is blocking you, or what you spent time on today.',
      side: 'bottom',
      align: 'end',
    },
  },
];

export function startTour({ onDone } = {}) {
  const steps = STEPS.filter((step) => document.querySelector(step.element));
  if (steps.length === 0) {
    if (onDone) onDone();
    return null;
  }
  const tour = driver({
    steps,
    showProgress: true,
    progressText: '{{current}} of {{total}}',
    nextBtnText: 'Next',
    prevBtnText: 'Back',
    doneBtnText: 'Done',
    popoverClass: 'cp-tour',
    overlayColor: '#091e42',
    overlayOpacity: 0.55,
    stagePadding: 6,
    stageRadius: 12,
    smoothScroll: true,
    allowKeyboardControl: true,
    onDestroyed: () => {
      if (onDone) onDone();
    },
  });
  tour.drive();
  return tour;
}
