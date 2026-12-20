// A notification is only a wake-up hint. Always pull authenticated inputs
// from storage, in order. A wake during the final empty read must survive it.
export function drainOnWake(pull, retryMs = 5000) {
  let draining = false,
    requested = false,
    retry;
  return async function wake() {
    requested = true;
    if (draining) return;
    clearTimeout(retry);
    draining = true;
    try {
      while (requested) {
        requested = false;
        while (await pull()) {
          // Drain the backlog before sleeping.
        }
      }
    } catch {
      console.error("Slicer queue unavailable. Retrying.");
      retry = setTimeout(wake, retryMs);
    } finally {
      draining = false;
    }
  };
}
