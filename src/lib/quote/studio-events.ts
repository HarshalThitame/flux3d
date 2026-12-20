import "server-only";
import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import {
  getSupabaseServiceRoleKey,
  getSupabaseUrl,
} from "@/lib/supabase/config";

// A wake carries no file, receipt, or customer data. The durable input is
// committed first. Retry delivery without making the upload wait on a socket.
export function notifySlicer(topic: string) {
  const key = getSupabaseServiceRoleKey();
  const url = getSupabaseUrl() + "/realtime/v1/api/broadcast";
  const send = async () => {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: [{ topic, event: "wake", payload: {}, private: true }],
        }),
        signal: AbortSignal.timeout(3000),
      });
      return response.ok;
    } catch {
      return false;
    }
  };
  const first = send();
  after(async () => {
    if (await first) return;
    if (!(await send())) console.warn("Slicer notification delayed");
  });
}

// Only called after checking the signed receipt against the current owner.
// Forward stage names for that job, never the private channel or model data.
export function streamStages(req: Request, topic: string, id: string) {
  const client = createClient(getSupabaseUrl(), getSupabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const channel = client.channel(topic, { config: { private: true } });
  let close: () => void;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      let closed = false;
      const timer = setTimeout(() => close(), 50000);
      close = () => {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        req.signal.removeEventListener("abort", close);
        void client
          .removeChannel(channel)
          .finally(() => client.realtime.disconnect());
        if (!cancelled) controller.close();
      };
      if (req.signal.aborted) return close();
      req.signal.addEventListener("abort", close, { once: true });
      channel
        .on("broadcast", { event: id }, ({ payload }) => {
          if (closed) return;
          const update = payload.done
            ? { done: true }
            : { stages: payload.stages };
          controller.enqueue(
            encoder.encode("data: " + JSON.stringify(update) + "\n\n"),
          );
          if (payload.done) close();
        })
        .subscribe((status) => {
          if (closed) return;
          if (status === "SUBSCRIBED")
            controller.enqueue(encoder.encode(": connected\n\n"));
          else close();
        });
    },
    cancel() {
      cancelled = true;
      close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
