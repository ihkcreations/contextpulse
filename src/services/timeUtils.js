/**
 * timeUtils.js
 * ---------------------------------------------------------------------------
 * Pure time-zone helpers shared by the timer and insights services. Kept in
 * their own module so both services can import them without a circular import.
 */

export const DEFAULT_TIME_ZONE = 'UTC';

/* -------------------------------------------------------------------------- */
/* Time zone helpers                                                          */
/* -------------------------------------------------------------------------- */

export function normalizeTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) {
    return DEFAULT_TIME_ZONE;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return timeZone;
  } catch (error) {
    return DEFAULT_TIME_ZONE;
  }
}

function timeZoneOffsetMs(utcMs, timeZone) {
  const date = new Date(Math.floor(utcMs / 1000) * 1000);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const map = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour) % 24,
    Number(map.minute),
    Number(map.second),
  );
  return asUtc - date.getTime();
}

/** Epoch milliseconds of local midnight for the given time zone. */
export function getDayStartMs(nowMs, timeZone) {
  const tz = normalizeTimeZone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(
      new Date(nowMs),
    );
    const map = {};
    for (const part of parts) {
      map[part.type] = part.value;
    }
    const guess = Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day), 0, 0, 0, 0);
    const offset = timeZoneOffsetMs(guess, tz);
    let start = guess - offset;
    const refinedOffset = timeZoneOffsetMs(start, tz);
    if (refinedOffset !== offset) {
      start = guess - refinedOffset;
    }
    return start;
  } catch (error) {
    const date = new Date(nowMs);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  }
}

/** Local calendar date (YYYY-MM-DD) in the given time zone. */
export function getDayKey(epochMs, timeZone) {
  const tz = normalizeTimeZone(timeZone);
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      new Date(epochMs),
    );
  } catch (error) {
    return new Date(epochMs).toISOString().slice(0, 10);
  }
}
