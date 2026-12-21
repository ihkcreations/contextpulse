import { events, showFlag } from '@forge/bridge';

/**
 * Emits a Forge events-bus event. Used to tell the global background script
 * (and any other ContextPulse module on the same page) that timer state
 * changed. Fails silently if events are unavailable.
 */
export function emitAppEvent(name, payload) {
  try {
    events.emit(name, payload);
  } catch (error) {
    /* non-fatal: polling still keeps modules in sync */
  }
}

/**
 * Subscribes to a Forge events-bus event. Returns an unsubscribe function.
 * `events.on` returns a Promise<Subscription> in @forge/bridge, so cleanup
 * resolves it first; both sync and async shapes are tolerated.
 */
export function onAppEvent(name, handler) {
  try {
    const subscription = events.on(name, (payload) => {
      try {
        handler(payload);
      } catch (error) {
        /* ignore handler errors */
      }
    });
    return () => {
      try {
        Promise.resolve(subscription)
          .then((sub) => {
            if (sub && typeof sub.unsubscribe === 'function') {
              sub.unsubscribe();
            }
          })
          .catch(() => {});
      } catch (error) {
        /* ignore */
      }
    };
  } catch (error) {
    return () => {};
  }
}

/** Shows a native Jira flag when available; never throws. */
export function showJiraFlag({ id, title, description, type = 'info' }) {
  try {
    const handle = showFlag({
      id: id || `contextpulse-${Date.now()}`,
      title,
      description,
      type,
      isAutoDismiss: true,
    });
    if (handle && typeof handle.catch === 'function') {
      handle.catch(() => {});
    }
  } catch (error) {
    /* flags are a progressive enhancement */
  }
}
