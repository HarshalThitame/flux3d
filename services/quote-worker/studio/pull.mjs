// Both relay slots share a single durable queue and a private channel.
import { drainOnWake } from "./listen.mjs";
import { convert } from "./conversion.mjs";
import { createClient } from "@supabase/supabase-js";
import { setTimeout as wait } from "node:timers/promises";
import { relay } from "../../../src/lib/quote/studio-relay.mjs";
const env = process.env;
const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch(url, options) {
        // Bound small control requests during Wi-Fi interruptions. Large
        // model uploads and downloads retain their normal transfer time.
        const path = new URL(url).pathname;
        if (!path.endsWith("/worker/pulse") && !path.includes("/object/list/"))
          return fetch(url, options);
        const timeout = AbortSignal.timeout(8000);
        const signal = options?.signal
          ? AbortSignal.any([options.signal, timeout])
          : timeout;
        return fetch(url, { ...options, signal });
      },
    },
  },
);
const queue = relay(supabase.storage, env.FLUX_STUDIO_KEY);
const origin = "http://127.0.0.1:8791";
async function health() {
  const response = await fetch(origin + "/relay-health", {
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok || !(await response.json()).isolated)
    throw Error("Update slicer service");
}
const running = new Map();
let channel;
function progress(id, payload) {
  if (channel?.state === "joined")
    void channel
      .send({ type: "broadcast", event: id, payload })
      .catch(() => {});
}

// Serialize pulse writes so a slow earlier update cannot overwrite newer stages.
let retryPulse;
let writing = false,
  dirty = false;
async function pulse() {
  if (!channel) return;
  dirty = true;
  if (writing) return;
  clearTimeout(retryPulse);
  writing = true;
  try {
    while (dirty) {
      dirty = false;
      await health();
      const [first, ...other] = [...running].map(([active, stages]) => ({
        active,
        stages,
      }));
      await queue.heartbeat(first?.active, first?.stages, other);
    }
  } catch {
    console.error("Slicer heartbeat unavailable. Retrying.");
    retryPulse = setTimeout(pulse, 5000);
  } finally {
    writing = false;
  }
}
async function execute(params, bytes, remoteId) {
  let stages = [];
  if (params.convert === "geometry")
    return convert(
      bytes,
      process.env.FLUX_CONVERSION_PYTHON,
      params.allowedFormats,
    );
  await health();
  const req = await fetch(
    origin + "/slice?" + new URLSearchParams({ ...params, isolated: "1" }),
    {
      method: "POST",
      headers: { origin, "content-type": "application/octet-stream" },
      body: bytes,
    },
  );
  if (req.status === 429 || req.status >= 500) throw Error("Busy");
  if (!req.ok) return { state: "failed" };
  const { id } = await req.json();
  for (let i = 0; i < 3600; i++) {
    await wait(250);
    const res = await fetch(origin + "/slice/" + id);
    if (!res.ok) throw Error("Worker unavailable");
    const answer = await res.json();
    if (answer.state === "queued") continue;
    const latest = answer.stages ?? answer.result?.stages ?? [];
    if (!running.has(remoteId) || latest.length > stages.length) {
      stages = latest;
      running.set(remoteId, stages);
      progress(remoteId, { stages });
      void pulse();
    }
    if (["ready", "failed"].includes(answer.state)) return answer;
  }
  throw Error("Timed out");
}
if (process.argv.includes("--test")) {
  const { BoxGeometry, Mesh } = await import("three");
  const { STLExporter } =
    await import("three/examples/jsm/exporters/STLExporter.js");
  const mesh = new Mesh(new BoxGeometry(20, 20, 20));
  const bytes = Buffer.from(
    new STLExporter().parse(mesh, { binary: true }).buffer,
  );
  const catalog = await (await fetch(origin + "/api/materials")).json();
  const pla = catalog.materials?.find((m) => m.name === "PLA");
  if (!pla) throw Error("PLA unavailable");
  const id = await queue.enqueue(
    {
      printer: "A1",
      material: pla.name,
      materialId: pla.id,
      quotedRate: String(pla.pricePerGram),
      layer: "0.20",
      pattern: "grid",
      support: "tree",
      walls: "2",
      brim: "auto",
      infill: "15",
    },
    bytes,
  );
  try {
    await queue.pull(execute);
    const answer = await queue.result(id);
    if (answer.state !== "ready" || answer.result.layers !== 100)
      throw Error("Test failed");
    console.log(
      "Private storage → local Bambu → private result",
      answer.result,
    );
  } finally {
    for (const kind of ["in", "out"]) {
      if ((await queue.list(kind, id)).length) await queue.remove(kind, id);
      if ((await queue.list(kind, id)).length)
        throw Error("Test cleanup failed");
    }
    console.log("Test objects removed");
  }
} else {
  async function pullOne() {
    await health();
    let current;
    try {
      return await queue.pull(
        (params, bytes, id) => {
          current = id;
          if (params.convert === "geometry") {
            running.set(id, []);
            void pulse();
          }
          return execute(params, bytes, id);
        },
        {
          clean: false,
          onComplete: (id) => progress(id, { done: true }),
        },
      );
    } finally {
      if (current && running.delete(current)) void pulse();
    }
  }
  const slots = [drainOnWake(pullOne), drainOnWake(pullOne)];
  const wake = () => Promise.all(slots.map((start) => start()));
  channel = supabase.channel(queue.topic, { config: { private: true } });
  channel
    .on("broadcast", { event: "wake" }, () => void wake())
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        console.log("Private slicer channel connected.");
        void wake();
      } else {
        console.error("Private slicer channel reconnecting:", status);
      }
    });

  // Keep availability independent from job discovery. If the socket is down,
  // recover durable work until Supabase automatically rejoins the channel.
  void pulse();
  setInterval(() => {
    void pulse();
    if (channel.state !== "joined") void wake();
  }, 30000);

  // Expired file maintenance must not delay a new slice.
  const cleanup = () =>
    queue.cleanup().catch(() => console.error("Studio cleanup deferred."));
  void cleanup();
  setInterval(cleanup, 3600000);
}
