// Run explicitly with node --env-file=.env.local .../production-check.mjs --storage.
// Only synthetic geometry, never consume a production queue.
import { createClient } from "@supabase/supabase-js";
import { randomBytes, createCipheriv, createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { BoxGeometry, Mesh } from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { relay, plateLimit } from "../../../src/lib/quote/studio-relay.mjs";
const origin = "http://127.0.0.1:8791";
const material = (
  await (await fetch(origin + "/api/materials")).json()
).materials.find((m) => m.name === "PLA");
const settings = {
  printer: "A1",
  material: "PLA",
  materialId: material.id,
  quotedRate: String(material.pricePerGram),
  layer: "0.20",
  pattern: "grid",
  support: "tree",
  walls: "2",
  brim: "auto",
  infill: "15",
  pricing: "v2",
  isolated: "1",
};
function box(side, n = 1) {
  const mesh = new Mesh(new BoxGeometry(side, side, side, n, n, n));
  return Buffer.from(new STLExporter().parse(mesh, { binary: true }).buffer);
}
async function run(bytes, params = settings) {
  const start = Date.now();
  const res = await fetch(origin + "/slice?" + new URLSearchParams(params), {
    method: "POST",
    headers: { origin, "Content-Type": "application/octet-stream" },
    body: bytes,
  });
  if (!res.ok) return { status: res.status };
  const { id } = await res.json();
  while (Date.now() - start < 210000) {
    await wait(900);
    const answer = await (await fetch(origin + "/slice/" + id)).json();
    if (["ready", "failed"].includes(answer.state)) {
      const { grams, seconds, layers, dimensions, version } =
        answer.result ?? {};
      console.log({
        state: answer.state,
        grams,
        seconds,
        layers,
        dimensions,
        version,
        ms: Date.now() - start,
      });
      return answer;
    }
  }
  throw Error("timeout");
}
if (process.argv.includes("--storage")) {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
  const queue = relay(client.storage, randomBytes(32).toString("hex"));
  const bytes = box(20, 295);
  assert(bytes.length >= 50000000 && bytes.length <= plateLimit);
  const owner = "synthetic";
  const digest = createHash("sha256").update(bytes).digest("hex");
  console.log({ bytes: bytes.length, digest });
  if (process.env.CHECK_STL)
    writeFileSync(process.env.CHECK_STL, bytes, { flag: "wx" });
  const { url, key, ticket } = await queue.startUpload(
    owner,
    bytes.length,
    settings,
  );
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
  const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
  const id = ticket.split(".")[0];
  const start = Date.now();
  try {
    const response = await fetch(url, {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body,
    });
    console.log({ upload: response.status, ms: Date.now() - start });
    assert(response.ok);
    const finish = (user) =>
      queue.finishUpload(
        user,
        bytes.length,
        settings,
        ticket,
        iv.toString("hex"),
        cipher.getAuthTag().toString("hex"),
      );
    assert.equal(await finish("different-user"), null);
    assert.equal(queue.verify(await finish(owner), owner), id);
    await queue.pull((p, b) => run(b, p));
    const answer = await queue.result(id);
    assert.equal(answer.state, "ready");
    assert.equal(answer.production.digest, digest);
    assert((await queue.production(id, digest)).equals(bytes));
    console.log("Verified retention, ms:", Date.now() - start);
  } finally {
    for (const kind of ["uploads", "in", "out", "retained"]) {
      await queue.remove(kind, id);
      assert.equal((await queue.list(kind, id)).length, 0);
    }
    console.log("Test storage clean");
  }
} else {
  const sizes = Array.from({ length: 10 }, (_, i) => 16 + i * 2);
  const results = await Promise.all(sizes.map((n) => run(box(n))));
  const rejected = results.filter((r) => r.status === 429).length;
  console.log({ accepted: results.length - rejected, rejected });
  for (const [i, answer] of results.entries()) {
    const r = answer.status === 429 ? await run(box(sizes[i])) : answer;
    assert.equal(r.state, "ready");
    assert.deepEqual(r.result.dimensions, Array(3).fill(sizes[i]));
    assert.equal(r.result.layers, sizes[i] * 5);
  }
  assert.equal((await run(Buffer.alloc(134))).status, 422);
  console.log("Concurrent isolation and retry passed");
}
