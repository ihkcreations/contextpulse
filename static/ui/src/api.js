import { invoke } from '@forge/bridge';

/**
 * Calls a Forge resolver. Read resolvers signal failures with `{ __error }`
 * (see src/resolvers.js) - those are converted into rejected promises here so
 * UI code can handle every failure through one try/catch path.
 */
export async function callResolver(name, payload = {}) {
  const result = await invoke(name, payload);
  if (result && typeof result === 'object' && typeof result.__error === 'string') {
    throw new Error(result.__error);
  }
  return result;
}

/** Browser IANA time zone (fallback: Jira-provided context time zone or UTC). */
export function getTimeZone(fallback) {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) return zone;
  } catch (error) {
    /* ignore */
  }
  return fallback || 'UTC';
}
