import React from 'react';
import blankCanvas from '../assets/undraw/blank-canvas.svg?raw';
import noData from '../assets/undraw/no-data.svg?raw';
import timeManagement from '../assets/undraw/time-management.svg?raw';
import timeline from '../assets/undraw/timeline.svg?raw';
import goals from '../assets/undraw/goals.svg?raw';
import teamSpirit from '../assets/undraw/team-spirit.svg?raw';

/**
 * Empty-state art: illustrations from unDraw (https://undraw.co, by Katerina
 * Limpitsouni, free to use under the unDraw licence, no attribution required).
 * The SVGs are bundled locally (no network request) and their accent
 * (`currentColor`) is set to the app blue through CSS.
 * Files were reviewed and stripped of metadata attributes; no scripts or links.
 * Decorative only: aria-hidden.
 */
const ART = {
  focus: blankCanvas, // nothing assigned yet
  chart: noData, // no chart data yet
  sessions: timeManagement, // no sessions yet
  path: timeline, // everything blocked or filtered
  goals, // progress and goals
  team: teamSpirit, // team focus
};

export default function EmptyArt({ name = 'focus', size = 148 }) {
  const svg = ART[name] || ART.focus;
  return (
    <span
      className="cp-empty-art"
      aria-hidden="true"
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
