/** Shared formatting + small pure helpers for the ContextPulse UI. */

export function pad2(value) {
  return String(Math.max(0, Math.floor(Number(value) || 0))).padStart(2, '0');
}

/**
 * Formats elapsed milliseconds as a ticking clock:
 *   MM:SS under an hour, HH:MM:SS from an hour onwards.
 */
export function formatClock(ms) {
  const totalSeconds = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${pad2(minutes)}:${pad2(seconds)}`;
  }
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

/** Short human duration: "1h 25m", "25m", "42s". */
export function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${pad2(minutes)}m` : `${hours}h`;
  }
  return `${totalMinutes}m`;
}

/** Precise duration for helper text: "24m 12s". */
export function formatDurationPrecise(ms) {
  const totalSeconds = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${pad2(seconds)}s`;
  return `${seconds}s`;
}

export function formatTimeOfDay(epochMs) {
  const date = new Date(Number(epochMs) || Date.now());
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** 12-hour clock time, e.g. "12:40 AM" (returns "" for missing/invalid timestamps). */
export function formatTime12(epochMs) {
  const ms = Number(epochMs);
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const date = new Date(ms);
  let hours = date.getHours();
  const suffix = hours >= 12 ? 'PM' : 'AM';
  hours %= 12;
  if (hours === 0) hours = 12;
  return `${hours}:${pad2(date.getMinutes())} ${suffix}`;
}

/** Always-padded duration clock: HH:MM:SS (used in the task table + live session row). */
export function formatHms(ms) {
  const totalSeconds = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

/**
 * Age of an issue in calendar days, starting at Day 1 on the creation date
 * (e.g. created yesterday -> "Day 2"). Returns null when the date is invalid.
 */
export function issueAgeDay(createdIso, now = Date.now()) {
  const created = typeof createdIso === 'number' ? createdIso : Date.parse(createdIso);
  if (!Number.isFinite(created)) return null;
  const a = new Date(created);
  const b = new Date(now);
  const dayA = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const dayB = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  const days = Math.round((dayB - dayA) / 86400000) + 1;
  return Math.max(1, days);
}

/** Up to two uppercase initials for an avatar fallback ("Priya Nair" -> "PN"). */
export function initialsOf(name) {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  const letters = words.slice(0, 2).map((word) => word[0].toUpperCase());
  return letters.join('');
}

export function isSameLocalDay(a, b) {
  const da = new Date(Number(a) || 0);
  const db = new Date(Number(b) || 0);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function formatDayLabel(epochMs, now = Date.now()) {
  if (isSameLocalDay(epochMs, now)) return 'Today';
  if (isSameLocalDay(epochMs, now - 24 * 60 * 60 * 1000)) return 'Yesterday';
  const date = new Date(Number(epochMs) || now);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function formatRelative(epochMs, now = Date.now()) {
  const value = Number(epochMs);
  if (!Number.isFinite(value) || value <= 0) return '';
  const diff = Math.max(0, now - value);
  if (diff < 45 * 1000) return 'just now';
  if (diff < 60 * 60 * 1000) return `${Math.max(1, Math.floor(diff / 60000))}m ago`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)}h ago`;
  return formatDayLabel(value, now);
}

export function formatDateShort(isoOrMs) {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function pluralize(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural || `${singular}s`}`;
}

export function truncate(text, maxLength = 80) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(1, maxLength - 1)).trimEnd()}\u2026`;
}

/** Turns any thrown value into a clean, human-readable message. */
export function extractErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const raw =
    error && typeof error === 'object' && typeof error.message === 'string'
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  const cleaned = raw.replace(/^Error:\s*/i, '').trim();
  return cleaned || fallback;
}

/** Maps Jira status category keys to CSS tone names. */
export function statusCategoryTone(categoryKey) {
  const key = String(categoryKey || '').toLowerCase();
  if (key === 'done') return 'done';
  if (key === 'indeterminate') return 'progress';
  return 'todo';
}

/** Maps Jira status category keys to CP lozenge tones. */
export function statusLozengeTone(categoryKey) {
  const key = String(categoryKey || '').toLowerCase();
  if (key === 'done') return 'green';
  if (key === 'indeterminate') return 'blue';
  return 'neutral';
}

/** Status category -> chart bar colour. */
export function statusCategoryColor(categoryKey) {
  const tone = statusCategoryTone(categoryKey);
  if (tone === 'done') return '#00875A';
  if (tone === 'progress') return '#0052CC';
  return '#6554C0';
}

export function priorityTone(priorityName, rank) {
  const numeric = Number(rank) || 6;
  if (numeric <= 1) return 'highest';
  if (numeric === 2) return 'high';
  if (numeric === 3) return 'medium';
  if (numeric === 4) return 'low';
  if (numeric === 5) return 'lowest';
  return 'medium';
}

export function healthTone(level) {
  if (level === 'fragmented') return 'amber';
  if (level === 'scattered') return 'red';
  return 'green';
}

export function isRunningTimer(timer) {
  return Boolean(timer && timer.status === 'running');
}

/**
 * Live "today" portion of the active timer in milliseconds.
 * - started today -> the full live elapsed time
 * - started before today and still running -> time since local midnight
 * - started before today and paused -> 0 (nothing added to today)
 */
export function liveActiveTodayMs(activeTimer, liveElapsedMs, dayStartMs, nowMs = Date.now()) {
  if (!activeTimer) return 0;
  const started = Number(activeTimer.startedAt) || 0;
  const dayStart = Number(dayStartMs) || 0;
  if (!dayStart || started >= dayStart) {
    return Math.max(0, Number(liveElapsedMs) || 0);
  }
  if (activeTimer.status === 'running') {
    return Math.max(0, nowMs - dayStart);
  }
  return 0;
}
