import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createCipheriv } from "node:crypto";
import { relay } from "../../../src/lib/quote/studio-relay.mjs";

function fixture() {
  const files = new Map();
  const bucket = {
    async createSignedUploadUrl(key) {
      return { data: { signedUrl: key } };
    },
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
          metadata: { size: file.data.length },
        }));
      return { data };
    },
  };
  const stl = Buffer.alloc(134);
  stl.writeUInt32LE(1, 80);
  return {
    files,
    bucket,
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
    await q.heartbeat(job, ["layers", "walls"]);
    assert.deepEqual((await q.status(id)).stages, ["layers", "walls"]);
    assert.equal((await q.status("another-job")).stages, undefined);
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

test("50 MiB signed uploads bind settings, owner and length and remove the ciphertext", async () => {
  const { files, q, stl } = fixture();
  const limit = 50 * 1024 ** 2;
  await assert.rejects(q.startUpload("a", 52428834, {}));
  const size = 52428784;
  assert.equal(size, limit - ((limit - 84) % 50));
  await q.startUpload("a", size, {});
  const settings = { printer: "A2L" };
  const { ticket, key, url } = await q.startUpload("a", stl.length, settings);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
  const data = Buffer.concat([cipher.update(stl), cipher.final()]);
  const finish = (user, params) =>
    q.finishUpload(
      user,
      stl.length,
      params,
      ticket,
      iv.toString("hex"),
      cipher.getAuthTag().toString("hex"),
    );
  assert.equal(await finish("a", settings), null);
  files.set(url, { data, created_at: new Date().toISOString() });
  assert.equal(await finish("b", settings), null);
  assert.equal(await finish("a", {}), null);
  const token = await finish("a", settings);
  const id = q.verify(token, "a");
  assert.ok(id);
  await q.pull(async (params, input) => {
    assert.deepEqual(params, settings);
    assert.deepEqual(input, stl);
    return { state: "ready" };
  });
  assert.equal((await q.result(id)).state, "ready");
  assert.ok(!files.has(url));
});
test("retrying a result upload reuses the completed slice", async () => {
  const { q, stl, bucket } = fixture();
  const id = await q.enqueue({}, stl);
  const upload = bucket.upload;
  let calls = 0;
  const execute = async () => {
    calls++;
    return { state: "ready" };
  };
  bucket.upload = async () => ({ error: true });
  await assert.rejects(q.pull(execute));
  bucket.upload = upload;
  await q.pull(execute);
  assert.equal(calls, 1);
  assert.equal((await q.result(id)).state, "ready");
});

test("production copy is bound to the completed plate and expires independently", async () => {
  const { q, files, stl } = fixture();
  const id = await q.enqueue({ pricing: "v2", materialId: "pla" }, stl);
  await q.pull(async () => ({ state: "ready", result: { grams: 5 } }));
  const { production } = await q.result(id);
  assert.equal(production.settings.materialId, "pla");
  assert.deepEqual(await q.production(id, production.digest), stl);
  await assert.rejects(q.production(id, "bad"));
  const retained = [...files.entries()].find(([k]) =>
    k.includes("/retained/"),
  )[1];
  retained.data[35] ^= 1;
  await assert.rejects(q.production(id, production.digest));
  retained.created_at = new Date(Date.now() - 86400001).toISOString();
  await q.pull(async () => {
    throw Error();
  });
  assert.equal((await q.list("retained")).length, 0);
});

test("eight guest conversions retain separate encrypted previews and receipts", async () => {
  const { q, bucket, files, stl } = fixture();
  bucket.createSignedUrl = async (key) => ({ data: { signedUrl: key } });
  const { createDecipheriv, createHash } = await import("node:crypto");
  const settings = { convert: "geometry" };
  const customers = await Promise.all(
    Array.from({ length: 8 }, async (_, i) => {
      const owner = "guest:" + i;
      const bytes = Buffer.from("v " + i + " 0 0\n");
      const { ticket, key, url } = await q.startUpload(
        owner,
        bytes.length,
        settings,
      );
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
      await bucket.upload(
        url,
        Buffer.concat([cipher.update(bytes), cipher.final()]),
      );
      const token = await q.finishUpload(
        owner,
        bytes.length,
        settings,
        ticket,
        iv.toString("hex"),
        cipher.getAuthTag().toString("hex"),
      );
      assert.ok(token);
      return { owner, token, bytes };
    }),
  );
  assert.equal((await q.list("in")).length, 8);
  for (const { owner, token, bytes } of customers) {
    const id = q.verify(token, owner);
    for (const other of customers)
      if (other.owner !== owner)
        assert.equal(q.verify(token, other.owner), null);
    await q.pull(async (_, input) => {
      assert.deepEqual(input, bytes);
      const model = Buffer.from(stl);
      input.copy(model);
      return { state: "ready", model };
    });
    const answer = await q.result(id);
    assert.equal(answer.production, undefined);
    const preview = await q.preview(id, answer.preview);
    assert.equal(
      preview.digest,
      createHash("sha256").update(bytes).digest("hex"),
    );
    const encrypted = files.get(preview.url).data;
    assert.ok(!encrypted.includes(bytes));
    const decode = (hex) => Buffer.from(hex, "hex");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      decode(preview.key),
      decode(preview.iv),
    );
    decipher.setAuthTag(decode(preview.tag));
    const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    assert.deepEqual(plain.subarray(0, bytes.length), bytes);
    assert.deepEqual(await q.convertedModel(id, preview.digest), plain);
    await assert.rejects(q.convertedModel(id, "wrong digest"));
    encrypted[0] ^= 1;
    await assert.rejects(q.convertedModel(id, preview.digest));
  }
  assert.equal((await q.list("uploads")).length, 0);
  for (const file of files.values())
    file.created_at = new Date(0).toISOString();
  await q.pull(() => assert.fail("unexpected job"));
  assert.equal(files.size, 0);
});

test("overlapping wakes drain once and a wake during the last read is preserved", async () => {
  const { drainOnWake } = await import("./listen.mjs");
  const { q, stl } = fixture();
  const jobs = [],
    completed = [];
  let reading = false;
  const wake = drainOnWake(async () => {
    assert.equal(reading, false);
    reading = true;
    const found = await q.pull(
      async (_, __, id) => {
        jobs.push(id);
        await wake();
        return { state: "ready", result: { grams: 1 } };
      },
      { clean: false, onComplete: (id) => completed.push(id) },
    );
    if (!found && jobs.length === 1) {
      await q.enqueue({}, stl);
      await wake();
    }
    reading = false;
    return found;
  });
  await q.enqueue({}, stl);
  await Promise.all([wake(), wake()]);
  assert.equal(new Set(jobs).size, 2);
  assert.equal(jobs.length, 2);
  assert.deepEqual(completed, jobs);
});

test("two jobs keep distinct inputs, stages and results even when the second finishes first", async () => {
  const { q, stl } = fixture();
  const second = Buffer.from(stl);
  second[0] = 2;
  const a = await q.enqueue({ printer: "A1" }, stl);
  const b = await q.enqueue({ printer: "X2D" }, second);
  const c = await q.enqueue({ printer: "A2L" }, stl);
  const release = Promise.withResolvers();
  const started = Promise.withResolvers();
  const first = q.pull(async (params, bytes, id) => {
    assert.equal(id, a);
    assert.equal(params.printer, "A1");
    assert.deepEqual(bytes, stl);
    started.resolve();
    await release.promise;
    return { state: "ready", result: { grams: 11 } };
  });
  await started.promise;
  await q.pull(async (params, bytes, id) => {
    assert.equal(id, b);
    assert.equal(params.printer, "X2D");
    assert.deepEqual(bytes, second);
    await q.heartbeat(a, ["layers"], [{ active: b, stages: ["walls"] }]);
    assert.deepEqual((await q.status(a)).stages, ["layers"]);
    assert.deepEqual((await q.status(b)).stages, ["walls"]);
    assert.equal((await q.status(c)).stages, undefined);
    assert.equal(await q.pull(() => assert.fail("third job started")), false);
    return { state: "ready", result: { grams: 22 } };
  });
  assert.equal((await q.result(a)).state, "queued");
  release.resolve();
  await first;
  assert.equal((await q.result(a)).result.grams, 11);
  assert.equal((await q.result(b)).result.grams, 22);
  assert.equal((await q.result(c)).state, "queued");
});
