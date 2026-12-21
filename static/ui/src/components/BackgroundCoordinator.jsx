import { useEffect } from 'react';
import { emitAppEvent, onAppEvent } from '../utils/bridge';

/**
 * Invisible coordinator loaded by the jira:globalBackgroundScript module
 * (Preview). It listens on the Forge events bus for `contextpulse:state-changed`
 * from any ContextPulse module rendered on the same Jira page, and re-broadcasts
 * `contextpulse:sync` so every ContextPulse module on that page refreshes
 * immediately. Cross-page sync still runs through @forge/kvs polling, so the
 * app works identically if this module is unavailable.
 */
export default function BackgroundCoordinator() {
  useEffect(() => {
    emitAppEvent('contextpulse:background-ready', { at: Date.now() });
    return onAppEvent('contextpulse:state-changed', (payload) => {
      emitAppEvent('contextpulse:sync', {
        from: 'background',
        source: payload?.source || 'unknown',
        action: payload?.action || 'change',
        at: Date.now(),
      });
    });
  }, []);

  return null;
}
