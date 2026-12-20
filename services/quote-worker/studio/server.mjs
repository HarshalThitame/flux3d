import { catalog } from "./catalog.mjs";
// One user, one local worker. Only the local web interface may enqueue trusted STL jobs.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.umask(0o077);
const state = join(homedir(), ".local/state/flux3d-slicer");
mkdirSync(state, { recursive: true });
const db = new DatabaseSync(join(state, "jobs.db"));
db.exec(`PRAGMA secure_delete=ON;
CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY, created INTEGER, state TEXT, settings TEXT, stl BLOB, result TEXT
);
UPDATE jobs SET state='queued' WHERE state='slicing';`);
const host = "127.0.0.1",
  port = 8791,
  origin = "http://" + host + ":" + port;
const limit = 50 * 1024 ** 2;
const base = new URL(
  "../../../quote-studio-preview/Quote-Studio.html",
  import.meta.url,
);
const worker = fileURLToPath(new URL("studio.py", import.meta.url));
const eligible = db.prepare(
  "SELECT id,settings,stl FROM jobs WHERE state='queued' ORDER BY created LIMIT 1",
);
const finish = db.prepare(
  "UPDATE jobs SET state=?,result=?,stl=NULL WHERE id=?",
);
const running = new Map();
const parallelSize = 8 * 1024 ** 2;
function hasHeadroom() {
  try {
    const available = readFileSync("/proc/meminfo", "utf8").match(
      /MemAvailable:\s+(\d+)/,
    );
    return Number(available?.[1]) >= 1280 * 1024;
  } catch {
    return false;
  }
}
const status = db.prepare("SELECT state,result FROM jobs WHERE id=?");
const count = db.prepare(
  "SELECT count(*) AS n FROM jobs WHERE stl IS NOT NULL",
);
function cleanup() {
  db.prepare("DELETE FROM jobs WHERE created < ? AND state!='slicing'").run(
    Date.now() - 86400000,
  );
}
cleanup();
setInterval(cleanup, 3600000).unref();
async function run() {
  if (running.size >= 2) return;
  const job = eligible.get();
  if (!job) return;
  // Check before claiming the row. Large models run alone on this 8 GB host.
  if (
    running.size &&
    (job.stl.length > parallelSize ||
      running.values().next().value.large ||
      !hasHeadroom())
  )
    return;
  const stages = [];
  db.prepare("UPDATE jobs SET state='slicing' WHERE id=?").run(job.id);
  running.set(job.id, { stages, large: job.stl.length > parallelSize });
  if (running.size < 2) setImmediate(run);
  try {
    const stl = job.stl;
    const output = await new Promise((resolve, reject) => {
      const child = spawn("/usr/bin/python3", ["-B", worker, job.settings], {
        timeout: 145000,
        env: {
          HOME: homedir(),
          FLUX_ISOLATED: JSON.parse(job.settings).isolated === "1" ? "1" : "0",
          PATH: "/usr/bin:/bin:/snap/bin",
          LANG: "C.UTF-8",
          XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
          DISPLAY: process.env.DISPLAY,
          XAUTHORITY: process.env.XAUTHORITY,
          DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS,
        },
      });
      let text = "";
      child.stdout.on("data", (chunk) => (text += chunk));
      let pending = "";
      child.stderr.on("data", (chunk) => {
        const lines = (pending + chunk).split("\n");
        pending = lines.pop().slice(-64);
        for (const line of lines)
          if (
            /^(layers|walls|infill|overhangs|supports|gcode|metrics)$/.test(
              line,
            ) &&
            !stages.includes(line)
          )
            stages.push(line);
      });
      child.stdin.on("error", () => {});
      child.on("error", reject);
      child.once("close", (code) =>
        code === 0
          ? resolve(text)
          : reject(new Error(code === 124 ? "timeout" : "invalid")),
      );
      child.stdin.end(stl);
    });
    const result = JSON.parse(output);
    if (
      result.printer !== JSON.parse(job.settings).printer ||
      !(result.grams > 0 && result.seconds > 0 && result.layers > 0)
    )
      throw Error();
    const settings = JSON.parse(job.settings);
    if (settings.quotedRate) {
      result.pricePerGram = Number(settings.quotedRate);
      result.estimatePaise = Math.round(
        (Math.round(result.grams * 100) *
          Math.round(result.pricePerGram * 100)) /
          100,
      );
    }
    result.stages = [...stages];
    finish.run("ready", JSON.stringify(result), job.id);
  } catch (error) {
    finish.run(
      "failed",
      JSON.stringify({
        error: error.message === "timeout" ? "timeout" : "invalid",
      }),
      job.id,
    );
  } finally {
    running.delete(job.id);
    setImmediate(run);
  }
}
const server = createServer(async (req, res) => {
  function send(code, body, mime = "application/json") {
    res.writeHead(code, {
      "Content-Type": mime,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Referrer-Policy": "no-referrer",
    });
    res.end(mime === "application/json" ? JSON.stringify(body) : body);
  }
  try {
    if (req.headers.host !== host + ":" + port) return send(403, {});
    const url = new URL(req.url, origin);
    if (req.method === "GET" && url.pathname === "/relay-health")
      return send(200, { isolated: true });
    if (req.method === "GET" && url.pathname === "/api/materials") {
      try {
        return send(200, { materials: await catalog() });
      } catch {
        return send(503, { error: "Catalog unavailable" });
      }
    }
    if (req.method === "GET" && url.pathname === "/")
      return send(200, readFileSync(base), "text/html; charset=utf-8");
    if (req.method === "GET" && /^\/slice\/[a-f0-9-]{36}$/.test(url.pathname)) {
      const row = status.get(url.pathname.slice(7));
      return row
        ? send(200, {
            state: row.state,
            stages: running.get(url.pathname.slice(7))?.stages,
            result: JSON.parse(row.result),
          })
        : send(404, {});
    }
    if (
      req.method !== "POST" ||
      url.pathname !== "/slice" ||
      req.headers.origin !== origin ||
      req.headers["content-type"] !== "application/octet-stream"
    )
      return send(403, {});
    const size = Number(req.headers["content-length"]);
    if (
      !Number.isInteger(size) ||
      size < 134 ||
      size > limit ||
      req.url.length > 2048
    )
      return send(413, {});
    if (count.get().n >= 5) return send(429, {});
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    if (bytes.length !== size || 84 + bytes.readUInt32LE(80) * 50 !== size)
      return send(422, {});
    const params = Object.fromEntries(url.searchParams);
    let materials;
    try {
      materials = await catalog();
    } catch {
      return send(503, {});
    }
    const match = materials.find(
      (row) => row.id === params.materialId && row.name === params.material,
    );
    if (!match || Number(params.quotedRate) !== match.pricePerGram)
      return send(409, {});
    params.quotedRate = String(match.pricePerGram);
    const settings = JSON.stringify(params);
    const id = randomUUID();
    if (count.get().n >= 5) return send(429, {});
    db.prepare("INSERT INTO jobs VALUES(?,?,'queued',?,?,NULL)").run(
      id,
      Date.now(),
      settings,
      bytes,
    );
    send(202, { id });
    setImmediate(run);
  } catch {
    send(400, {});
  }
});
server.requestTimeout = 30000;
server.listen(port, host, () => {
  console.log("Flux3D local studio " + origin);
  run();
});
