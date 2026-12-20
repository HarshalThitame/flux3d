// Server only. One producer and one pull worker per key. Never trust a bucket entry
// until its authenticated envelope verifies the job ID, direction and payload.
import {
  createHmac,
  timingSafeEqual,
  randomBytes,
  randomUUID,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
export const plateLimit = 50 * 1024 ** 2;
export function relay(storage, secret) {
  if (!/^[a-f0-9]{64}$/.test(secret || ""))
    throw Error("Studio relay is not configured");
  const key = Buffer.from(secret, "hex");
  const root =
    "studio-" + createHash("sha256").update(key).digest("hex").slice(0, 24);
  const path = (kind, id) => root + "/" + kind + "/" + id;
  const bucket = storage.from("quote-models");
  const max = 4 * 1024 * 1024;
  async function put(name, header, bytes = Buffer.alloc(0)) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(name));
    const data = Buffer.concat([
      cipher.update(JSON.stringify(header) + "\n"),
      cipher.update(bytes),
      cipher.final(),
    ]);
    const { error } = await bucket.upload(
      name,
      Buffer.concat([iv, cipher.getAuthTag(), data]),
      {
        contentType: "application/octet-stream",
        cacheControl: "0",
        upsert: name === path("worker", "pulse"),
      },
    );
    if (error) throw Error("Storage write failed");
  }
  async function read(name, limit = max) {
    const { data, error } = await bucket.download(name);
    if (error || !data || data.size > limit + 8192)
      throw Error("Storage read failed");
    const b = Buffer.from(await data.arrayBuffer());
    const cipher = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
    cipher.setAAD(Buffer.from(name));
    cipher.setAuthTag(b.subarray(12, 28));
    const body = Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]);
    const split = body.indexOf(10);
    if (split < 0 || split > 8192) throw Error("Invalid job");
    return [
      JSON.parse(body.subarray(0, split).toString()),
      body.subarray(split + 1),
    ];
  }
  async function list(kind, search = "") {
    const { data, error } = await bucket.list(root + "/" + kind, {
      limit: 32,
      search,
      sortBy: { column: "created_at", order: "asc" },
    });
    if (error) throw Error("Cannot list studio jobs");
    return data.filter((f) => /^[a-f0-9-]{36}$/.test(f.name));
  }
  async function remove(kind, id) {
    const { error } = await bucket.remove([path(kind, id)]);
    if (error) throw Error("Storage cleanup failed");
  }
  async function enqueue(settings, bytes, id = randomUUID()) {
    if (
      bytes.length < 134 ||
      bytes.length > max ||
      bytes.readUInt32LE(80) * 50 + 84 !== bytes.length
    )
      throw Error("Invalid binary STL");
    if (JSON.stringify(settings).length > 2048)
      throw Error("Invalid parameters");
    await put(path("in", id), { settings, created: Date.now() }, bytes);
    return id;
  }
  function receipt(id, owner, created = Date.now()) {
    const tag = createHmac("sha256", key)
      .update(JSON.stringify(["receipt", owner, id, created]))
      .digest("hex");
    return [id, created, tag].join(".");
  }
  function verify(token, owner) {
    if (!/^[a-f0-9-]{36}\.\d{13}\.[a-f0-9]{64}$/.test(token)) return null;
    const [id, stamp] = token.split(".");
    if (Date.now() - Number(stamp) >= 86400000) return null;
    return timingSafeEqual(
      Buffer.from(token),
      Buffer.from(receipt(id, owner, Number(stamp))),
    )
      ? id
      : null;
  }
  async function heartbeat(active = "", stages = [], other = []) {
    await put(path("worker", "pulse"), {
      at: Date.now(),
      active,
      stages,
      other,
    });
  }
  async function status(id = "") {
    const { data, error } = await bucket.list(root + "/worker", {
      search: "pulse",
    });
    if (error) throw Error("Cannot check worker");
    if (!data.some((f) => f.name === "pulse"))
      return { online: false, slicing: false };
    const [pulse] = await read(path("worker", "pulse"));
    const online = Date.now() - pulse.at < 90000;
    // Match the verified job ID before returning any stage data.
    const running = [pulse, ...(pulse.other ?? [])].filter(
      (item) => item.active,
    );
    const current =
      online && id ? running.find((item) => item.active === id) : undefined;
    const slicing = !!current;
    return {
      online,
      slicing,
      ...(online && running.length && !slicing ? { busy: true } : {}),
      ...(current?.stages?.length ? { stages: current.stages } : {}),
    };
  }
  // The client receives only a per-upload key. A separate purpose-bound
  // receipt authorizes publishing this particular job after the PUT.
  const uploadKey = (id) =>
    createHmac("sha256", key)
      .update("upload:" + id)
      .digest();
  const uploadOwner = (owner, size, settings) =>
    JSON.stringify(["upload", owner, size, settings]);
  async function startUpload(owner, size, settings) {
    if (
      !Number.isSafeInteger(size) ||
      size < 1 ||
      size > plateLimit ||
      (settings.convert !== "geometry" && (size < 134 || (size - 84) % 50))
    )
      throw Error("Invalid STL length");
    const id = randomUUID();
    const { data, error } = await bucket.createSignedUploadUrl(
      path("uploads", id),
    );
    if (error || !data) throw Error("Upload unavailable");
    return {
      url: data.signedUrl,
      key: uploadKey(id).toString("hex"),
      ticket: receipt(id, uploadOwner(owner, size, settings)),
    };
  }
  function verifyUpload(ticket, owner, size, settings) {
    return verify(ticket, uploadOwner(owner, size, settings));
  }
  async function finishUpload(owner, size, settings, ticket, iv, tag) {
    const id = verifyUpload(ticket, owner, size, settings);
    if (
      !id ||
      !/^[a-f0-9]{24}$/.test(iv) ||
      !/^[a-f0-9]{32}$/.test(tag) ||
      Date.now() - Number(ticket.split(".")[1]) > 7200000
    )
      return null;
    const uploaded = (await list("uploads", id)).find((f) => f.name === id);
    if (!uploaded || Number(uploaded.metadata?.size) !== size) return null;
    if (!(await list("in", id)).length && !(await list("out", id)).length)
      await put(path("in", id), {
        created: Date.now(),
        settings,
        upload: { size, iv, tag },
      });
    return receipt(id, owner);
  }
  async function downloadPlate(id, upload, conversion) {
    const { data, error } = await bucket.download(path("uploads", id));
    if (error || !data) {
      if (!(await list("uploads", id)).length) return null;
      throw Error("Temporary download failure");
    }
    if (data.size !== upload.size || data.size > plateLimit) return null;
    const ciphertext = Buffer.from(await data.arrayBuffer());
    try {
      const cipher = createDecipheriv(
        "aes-256-gcm",
        uploadKey(id),
        Buffer.from(upload.iv, "hex"),
      );
      cipher.setAuthTag(Buffer.from(upload.tag, "hex"));
      const bytes = cipher.update(ciphertext);
      cipher.final();
      return conversion || bytes.readUInt32LE(80) * 50 + 84 === bytes.length
        ? bytes
        : null;
    } catch {
      return null;
    }
  }
  // The browser receives only the key for this one preview. The authenticated
  // result envelope protects the key, tag and digest from storage tampering.
  async function sealPreview(id, model, original) {
    const secret = randomBytes(32),
      iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", secret, iv);
    const data = Buffer.concat([cipher.update(model), cipher.final()]);
    const { error } = await bucket.upload(path("preview", id), data, {
      contentType: "application/octet-stream",
      upsert: true,
      cacheControl: "0",
    });
    if (error) throw Error("Preview unavailable");
    return {
      key: secret.toString("hex"),
      iv: iv.toString("hex"),
      tag: cipher.getAuthTag().toString("hex"),
      size: data.length,
      digest: createHash("sha256").update(original).digest("hex"),
    };
  }
  // Only use metadata read from the authenticated worker result. Never
  // accept decryption keys or converted STL bytes from a cart request.
  async function convertedModel(id, sourceDigest) {
    const { preview: meta } = await result(id);
    if (!meta || meta.digest !== sourceDigest || meta.size > plateLimit)
      throw Error("Conversion mismatch");
    const { data, error } = await bucket.download(path("preview", id));
    if (error || !data || data.size !== meta.size)
      throw Error("Missing converted model");
    const cipher = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(meta.key, "hex"),
      Buffer.from(meta.iv, "hex"),
    );
    cipher.setAuthTag(Buffer.from(meta.tag, "hex"));
    const model = Buffer.concat([
      cipher.update(Buffer.from(await data.arrayBuffer())),
      cipher.final(),
    ]);
    if (model.length < 134 || model.readUInt32LE(80) * 50 + 84 !== model.length)
      throw Error("Invalid converted STL");
    return model;
  }
  async function preview(id, metadata) {
    const { data, error } = await bucket.createSignedUrl(
      path("preview", id),
      120,
    );
    if (error || !data) throw Error("Preview unavailable");
    return { ...metadata, url: data.signedUrl };
  }
  async function result(id) {
    if (!(await list("out", id)).some((x) => x.name === id))
      return { state: "queued" };
    const [header, body] = await read(path("out", id));
    return header.format === 2 ? JSON.parse(body.toString()) : header;
  }
  // One relay process per namespace. Concurrent pulls share atomic in-memory
  // claims, but each completed job has its own retry buffer.
  const claimed = new Set();
  const pendingResults = new Map();
  async function cleanup() {
    const cutoff = Date.now() - 86400000;
    for (const f of await list("uploads")) {
      if (
        Date.parse(f.created_at) < cutoff &&
        !(await list("in", f.name)).length
      )
        await remove("uploads", f.name);
    }
    for (const f of await list("preview")) {
      if (Date.parse(f.created_at) < cutoff) await remove("preview", f.name);
    }
    for (const f of await list("retained")) {
      if (Date.parse(f.created_at) < cutoff) await remove("retained", f.name);
    }
    for (const f of await list("out")) {
      if (Date.parse(f.created_at) < cutoff) await remove("out", f.name);
    }
  }
  async function pull(execute, { clean = true, onComplete = null } = {}) {
    if (clean) await cleanup();
    const cutoff = Date.now() - 86400000;
    const inputs = await list("in");
    if (claimed.size >= 2) return false;
    const next = inputs.find((item) => !claimed.has(item.name));
    if (!next) return false;
    claimed.add(next.name);
    try {
      return await processInput(next, cutoff, execute, onComplete);
    } finally {
      claimed.delete(next.name);
    }
  }
  async function processInput(next, cutoff, execute, onComplete) {
    const id = next.name;
    const [job, bytes] = await read(path("in", id));
    if (Date.parse(next.created_at) < cutoff) {
      pendingResults.delete(id);
      if (job.upload) await remove("uploads", id);
      await remove("in", id);
      return true;
    }
    if ((await result(id)).state === "queued") {
      if (job.created >= cutoff) {
        if (!pendingResults.has(id)) {
          const input = job.upload
            ? await downloadPlate(
                id,
                job.upload,
                job.settings.convert === "geometry",
              )
            : bytes;
          const answer = input
            ? await execute(job.settings, input, id)
            : { state: "failed" };
          if (job.settings.convert === "geometry" && answer.state === "ready") {
            answer.preview = await sealPreview(id, answer.model, input);
            delete answer.model;
          } else if (
            job.settings.pricing === "v2" &&
            answer.state === "ready" &&
            input
          ) {
            // Re-seal verified bytes with the worker-only key, including direct uploads.
            const digest = createHash("sha256").update(input).digest("hex");
            if (!(await list("retained", id)).length)
              await put(path("retained", id), { digest }, input);
            answer.production = { digest, settings: job.settings };
          }
          let body = Buffer.from(JSON.stringify(answer));
          if (body.length > max && answer.result?.paths) {
            answer.result.paths = null;
            body = Buffer.from(JSON.stringify(answer));
          }
          if (body.length > max) body = Buffer.from('{"state":"failed"}');
          pendingResults.set(id, body);
        }
        await put(path("out", id), { format: 2 }, pendingResults.get(id));
      }
    }
    pendingResults.delete(id);
    onComplete?.(id);
    if (job.upload) await remove("uploads", id);
    await remove("in", id);
    return true;
  }
  return {
    topic: root + "-slicer",
    cleanup,
    preview,
    convertedModel,
    startUpload,
    finishUpload,
    verifyUpload,
    receipt,
    verify,
    heartbeat,
    status,
    enqueue,
    async production(id, digest) {
      const [header, bytes] = await read(path("retained", id), plateLimit);
      if (
        header.digest !== digest ||
        createHash("sha256").update(bytes).digest("hex") !== digest
      )
        throw Error("Plate verification failed");
      return bytes;
    },
    result,
    pull,
    remove,
    list,
  };
}
