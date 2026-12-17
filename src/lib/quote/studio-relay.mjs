// Server only. One producer and one pull worker per key. Never trust a bucket entry
// until its authenticated envelope verifies the job ID, direction and payload.
import {
  randomBytes,
  randomUUID,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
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
      { contentType: "application/octet-stream", upsert: false },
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
  async function result(id) {
    if (!(await list("out", id)).some((x) => x.name === id))
      return { state: "queued" };
    return (await read(path("out", id)))[0];
  }
  async function pull(execute) {
    const cutoff = Date.now() - 86400000;
    for (const f of await list("out")) {
      if (Date.parse(f.created_at) < cutoff) await remove("out", f.name);
    }
    const next = (await list("in"))[0];
    if (!next) return false;
    const id = next.name;
    if (Date.parse(next.created_at) < cutoff) {
      await remove("in", id);
      return true;
    }
    if ((await result(id)).state === "queued") {
      const [job, bytes] = await read(path("in", id));
      if (job.created >= cutoff) {
        const answer = await execute(job.settings, bytes);
        await put(path("out", id), answer);
      }
    }
    await remove("in", id);
    return true;
  }
  return { enqueue, result, pull, remove, list };
}
