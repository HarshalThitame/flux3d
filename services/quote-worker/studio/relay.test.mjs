import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { relay } from "../../../src/lib/quote/studio-relay.mjs";

function fixture() {
  const files = new Map();
  const bucket = {
    async upload(key, data) {
      files.set(key, { data, created_at: new Date().toISOString() });
      return {};
    },
    async download(key) {
      return { data: new Blob([files.get(key).data]) };
    },
    async remove(keys) {
      keys.forEach((k) => files.delete(k));
      return {};
    },
    async list(dir, { search }) {
      const data = Array.from(files)
        .filter(
          ([k]) =>
            k.startsWith(dir + "/") && k.slice(dir.length + 1).includes(search),
        )
        .map(([key, file]) => ({
          name: key.slice(dir.length + 1),
          created_at: file.created_at,
        }));
      return { data };
    },
  };
  const stl = Buffer.alloc(134);
  stl.writeUInt32LE(1, 80);
  return {
    files,
    stl,
    q: relay({ from: () => bucket }, randomBytes(32).toString("hex")),
  };
}

test("Offline jobs resume with a signed, owner-specific 24-hour receipt", async () => {
  const { files, stl, q } = fixture();
  const id = await q.enqueue({ printer: "A1" }, stl);
  const token = q.receipt(id, "alice");
  assert.equal(q.verify(token, "bob"), null);
  assert.equal(q.verify(token, "alice"), id);
  assert.equal(
    q.verify(q.receipt(id, "alice", Date.now() - 86400001), "alice"),
    null,
  );
  assert.equal((await q.status(id)).online, false);
  assert.equal((await q.result(id)).state, "queued");
  await assert.rejects(
    q.pull(async () => {
      throw Error("offline");
    }),
  );
  assert.equal((await q.list("in")).length, 1);
  const paths = "x".repeat(80000);
  await q.pull(async (settings, data, job) => {
    assert.equal(settings.printer, "A1");
    assert.deepEqual(data, stl);
    await q.heartbeat(job);
    assert.deepEqual(await q.status(id), { online: true, slicing: true });
    return { state: "ready", result: { paths } };
  });
  assert.equal((await q.list("in")).length, 0);
  assert.equal((await q.result(id)).result.paths, paths);
  const out = Array.from(files).find(([path]) => path.includes("/out/"))[1];
  out.data[30] ^= 1;
  await assert.rejects(q.result(id));
});
test("Oversized optional paths do not discard estimate", async () => {
  const { q, stl } = fixture();
  const id = await q.enqueue({}, stl);
  await q.pull(async () => ({
    state: "ready",
    result: { grams: 3.69, paths: "z".repeat(4200000) },
  }));
  assert.deepEqual((await q.result(id)).result, { grams: 3.69, paths: null });
});
