// Run from the repository root with disposable local credentials only.
import { createClient } from "@supabase/supabase-js";
import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
  randomUUID,
} from "node:crypto";
import assert from "node:assert/strict";
const root = process.cwd(),
  { relay } = await import(root + "/src/lib/quote/studio-relay.mjs"),
  { convert } = await import(
    root + "/services/quote-worker/studio/conversion.mjs"
  );
const e = process.env,
  url = e.NEXT_PUBLIC_SUPABASE_URL;
assert.ok(e.FLUX_CONVERSION_PYTHON?.startsWith("/"));
assert.equal(url, "http://127.0.0.1:58421");
const client = createClient(url, e.SUPABASE_SERVICE_ROLE_KEY),
  anon = createClient(url, e.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const storage = client.storage,
  bucket = storage.from("quote-models");
if (!(await storage.getBucket("quote-models")).data) {
  const res = await storage.createBucket("quote-models", {
    public: false,
    fileSizeLimit: 52428800,
  });
  if (res.error) throw Error("bucket " + res.error.status);
}
const digest = (buf) => createHash("sha256").update(buf).digest("hex");
const q = relay(storage, randomBytes(32).toString("hex"));
const owner = "guest:" + randomUUID(),
  params = { convert: "geometry" };
const bytes = Buffer.alloc(50 * 1024 ** 2, 32);
bytes.write(
  "v 0 0 0\nv 20 0 0\nv 0 20 0\nv 0 0 20\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 3 1 4\n#",
);
const upload = await q.startUpload(owner, bytes.length, params);
const iv = randomBytes(12),
  cipher = createCipheriv("aes-256-gcm", Buffer.from(upload.key, "hex"), iv);
const put = await fetch(upload.url, {
  method: "PUT",
  headers: { "content-type": "application/octet-stream" },
  body: Buffer.concat([cipher.update(bytes), cipher.final()]),
});
console.log("PUT", put.status);
assert.ok(put.ok);
const receipt = await q.finishUpload(
  owner,
  bytes.length,
  params,
  upload.ticket,
  iv.toString("hex"),
  cipher.getAuthTag().toString("hex"),
);
assert.ok(receipt);
assert.equal(q.verify(receipt, "guest:other"), null);
const id = q.verify(receipt, owner);
await q.pull(async (settings, input) => {
  assert.equal(digest(input), digest(bytes));
  return convert(input, process.env.FLUX_CONVERSION_PYTHON);
});
const result = await q.result(id);
assert.equal(result.state, "ready");
const preview = await q.preview(id, result.preview);
assert.equal(preview.digest, digest(bytes));
const data = Buffer.from(await (await fetch(preview.url)).arrayBuffer());
const decode = (x) => Buffer.from(x, "hex"),
  dec = createDecipheriv(
    "aes-256-gcm",
    decode(preview.key),
    decode(preview.iv),
  );
dec.setAuthTag(decode(preview.tag));
const model = Buffer.concat([dec.update(data), dec.final()]);
assert.equal(model.length, 284);
console.log("verified", bytes.length, model.length);
const suffix = "/studio-locked/" + randomUUID() + ".original-0.stl",
  src = owner.slice(6) + suffix,
  dst = randomUUID() + suffix;
const saved = await bucket.upload(src, bytes, {
  contentType: "application/octet-stream",
});
assert.ok(!saved.error);
assert.ok((await anon.storage.from("quote-models").download(src)).error);
assert.ok(!(await bucket.copy(src, dst)).error);
assert.equal(
  digest(Buffer.from(await (await bucket.download(dst)).data.arrayBuffer())),
  digest(bytes),
);
console.log("anonymous rejected, storage copy SHA verified");
await bucket.remove([src, dst]);
await q.remove("preview", id);
await q.remove("out", id);
