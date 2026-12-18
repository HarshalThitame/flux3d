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
  async function read(name) {
    const { data, error } = await bucket.download(name);
    if (error || !data || data.size > max + 8192)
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
  async function enqueue(settings, bytes) {
    if (
      bytes.length < 134 ||
      bytes.length > max ||
      bytes.readUInt32LE(80) * 50 + 84 !== bytes.length
    )
      throw Error("Invalid binary STL");
    if (JSON.stringify(settings).length > 2048)
      throw Error("Invalid parameters");
    const id = randomUUID();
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
  async function heartbeat(active = "") {
    await put(path("worker", "pulse"), { at: Date.now(), active });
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
    return { online, slicing: online && !!id && pulse.active === id };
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
      size < 134 ||
      size > plateLimit ||
      (size - 84) % 50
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
  async function finishUpload(owner, size, settings, ticket, iv, tag) {
    const id = verify(ticket, uploadOwner(owner, size, settings));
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
  async function downloadPlate(id, upload) {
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
      return bytes.readUInt32LE(80) * 50 + 84 === bytes.length ? bytes : null;
    } catch {
      return null;
    }
  }
  async function result(id) {
    if (!(await list("out", id)).some((x) => x.name === id))
      return { state: "queued" };
    const [header, body] = await read(path("out", id));
    return header.format === 2 ? JSON.parse(body.toString()) : header;
  }
  // Retain only the current serialized answer if Storage is unavailable.
  // A retry should not download another 50 MiB or repeat a completed slice.
  let pendingResult;
  async function pull(execute) {
    const cutoff = Date.now() - 86400000;
    for (const f of await list("uploads")) {
      if (
        Date.parse(f.created_at) < cutoff &&
        !(await list("in", f.name)).length
      )
        await remove("uploads", f.name);
    }
    for (const f of await list("out")) {
      if (Date.parse(f.created_at) < cutoff) await remove("out", f.name);
    }
    const next = (await list("in"))[0];
    if (!next) return false;
    const id = next.name;
    const [job, bytes] = await read(path("in", id));
    if (Date.parse(next.created_at) < cutoff) {
      if (job.upload) await remove("uploads", id);
      await remove("in", id);
      return true;
    }
    if ((await result(id)).state === "queued") {
      if (job.created >= cutoff) {
        if (pendingResult?.id !== id) {
          const input = job.upload
            ? await downloadPlate(id, job.upload)
            : bytes;
          const answer = input
            ? await execute(job.settings, input, id)
            : { state: "failed" };
          let body = Buffer.from(JSON.stringify(answer));
          if (body.length > max && answer.result?.paths) {
            answer.result.paths = null;
            body = Buffer.from(JSON.stringify(answer));
          }
          if (body.length > max) body = Buffer.from('{"state":"failed"}');
          pendingResult = { id, body };
        }
        await put(path("out", id), { format: 2 }, pendingResult.body);
      }
    }
    pendingResult = undefined;
    if (job.upload) await remove("uploads", id);
    await remove("in", id);
    return true;
  }
  return {
    startUpload,
    finishUpload,
    receipt,
    verify,
    heartbeat,
    status,
    enqueue,
    result,
    pull,
    remove,
    list,
  };
}
