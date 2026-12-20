// The local SQLite queue serializes all Bambu jobs, including remote ones.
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
let active = "",
  stages = [];
async function execute(params, bytes, remoteId) {
  active = remoteId;
  stages = [];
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
  for (let i = 0; i < 900; i++) {
    if (i === 0 && !process.argv.includes("--test"))
      await queue.heartbeat(remoteId).catch(() => {});
    await wait(1000);
    const res = await fetch(origin + "/slice/" + id);
    if (!res.ok) throw Error("Worker unavailable");
    const answer = await res.json();
    if (["ready", "failed"].includes(answer.state)) return answer;
    if (
      answer.stages?.length > stages.length &&
      !process.argv.includes("--test")
    ) {
      stages = answer.stages;
      await queue.heartbeat(remoteId, stages).catch(() => {});
    }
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
  while (true) {
    let phase = "local slicer";
    try {
      await health();
      phase = "heartbeat";
      await queue.heartbeat();
      const pulse = setInterval(() => {
        queue.heartbeat(active, stages).catch(() => {});
      }, 30000);
      try {
        phase = "queue";
        if (await queue.pull(execute)) continue;
      } finally {
        clearInterval(pulse);
        active = "";
      }
    } catch {
      console.error("Relay unavailable during %s. Retrying in 5s.", phase);
      await wait(5000);
      continue;
    }
    await wait(30000);
  }
}
