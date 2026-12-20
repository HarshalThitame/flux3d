// Browser events are hints only. Never send local file names or model bytes.
const enabled = document.body.hasAttribute("data-activity");
export const journeyHeaders =
  enabled && globalThis.crypto?.randomUUID
    ? { "x-iq-journey": crypto.randomUUID() }
    : {};
export function activity(kind, count = 0) {
  if (!journeyHeaders["x-iq-journey"]) return;
  void fetch("/api/quote/studio/activity", {
    method: "POST",
    headers: { ...journeyHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({
      kind,
      count,
      device: innerWidth < 768 ? "Mobile" : "Desktop",
    }),
  }).catch(() => {});
}
