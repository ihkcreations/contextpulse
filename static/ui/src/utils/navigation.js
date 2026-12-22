import { router } from '@forge/bridge';

const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]*-\d+$/;

/**
 * Opens a real Jira issue from inside the Forge Custom UI iframe.
 *
 * Uses `router.open('/browse/KEY')` from @forge/bridge (the platform-native
 * way to open a relative Jira URL in a new tab; raw <a href> / window.open are
 * blocked by the iframe sandbox). Falls back to `router.navigate` if opening a
 * new tab is not possible. Returns `{ ok, via?, error? }` and never throws.
 */
export async function openJiraIssue(issueKey) {
  const key = String(issueKey || '')
    .trim()
    .toUpperCase();
  if (!ISSUE_KEY_PATTERN.test(key)) {
    return { ok: false, error: 'That issue key is not valid, so it could not be opened in Jira.' };
  }
  const path = `/browse/${key}`;
  let openError = null;
  try {
    if (router && typeof router.open === 'function') {
      await router.open(path);
      return { ok: true, via: 'open' };
    }
  } catch (error) {
    openError = error;
  }
  try {
    if (router && typeof router.navigate === 'function') {
      await router.navigate(path);
      return { ok: true, via: 'navigate' };
    }
  } catch (error) {
    openError = error;
  }
  console.warn(`[ContextPulse] Could not open ${key} in Jira`, openError);
  return {
    ok: false,
    error: `Could not open ${key} in Jira here. Open it from Jira's search or your board instead.`,
  };
}

/** Opens a linked page (for example Confluence) in a new tab. Never throws. */
export async function openExternalLink(url) {
  try {
    const parsed = new URL(String(url || ''));
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Only web links can be opened from here.' };
    }
    await router.open(parsed.toString());
    return { ok: true };
  } catch (error) {
    return { ok: false, error: 'Could not open that link from here.' };
  }
}
