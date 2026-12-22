import { rovo } from '@forge/bridge';

export const COACH_AGENT_KEY = 'contextpulse-coach';
export const COACH_AGENT_NAME = 'ContextPulse Coach';

export const DEFAULT_COACH_PROMPT =
  'What did I spend time on today, and which assigned issue should I focus on next?';

export const COACH_PROMPT_CHIPS = [
  'What did I spend time on today?',
  'Am I working on any blocked issues?',
  'Which assigned issue should I focus on next?',
  'Create a task to update the onboarding docs',
];

export const TREND_PROMPT_CHIPS = [
  'How did my focus change this week?',
  'Why do I switch tasks most often?',
  'Which day was my best focus day?',
  'What should I change next week?',
];

/**
 * Opens the Rovo chat sidebar with the ContextPulse Coach Forge agent
 * pre-loaded with an optional prompt (Forge bridge `rovo.open`).
 *
 * Rovo may be disabled on some Jira sites, and the bridge API throws when the
 * sidebar cannot be opened. Every path is wrapped so the caller gets a
 * friendly, actionable fallback message instead of a console error.
 */
export async function openContextPulseCoach(prompt) {
  const payload = {
    type: 'forge',
    agentName: COACH_AGENT_NAME,
    agentKey: COACH_AGENT_KEY,
    ...(prompt ? { prompt } : {}),
  };

  try {
    if (rovo && typeof rovo.isEnabled === 'function') {
      let enabled = true;
      try {
        enabled = await rovo.isEnabled();
      } catch (error) {
        enabled = true; // if the check itself is unavailable, still try to open
      }
      if (enabled === false) {
        return {
          ok: false,
          reason:
            'Rovo is not enabled on this Jira site yet. Ask your Jira admin to enable Rovo, then try "Ask ContextPulse Coach" again. Your timer, blocker checks and worklog drafts work without it.',
        };
      }
    }

    if (!rovo || typeof rovo.open !== 'function') {
      return {
        ok: false,
        reason:
          'This version of the Forge bridge does not expose the Rovo chat API. Open Rovo Chat from the top bar and choose "ContextPulse Coach" instead.',
      };
    }

    await rovo.open(payload);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason:
        'Rovo chat could not be opened here (Rovo may not be enabled on this site, or this view cannot open the sidebar). Open Rovo Chat from the top bar and pick "ContextPulse Coach" - all timer and worklog features still work.',
    };
  }
}
