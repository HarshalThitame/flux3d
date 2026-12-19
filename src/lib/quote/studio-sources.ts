import { createHash } from "node:crypto";
import { z } from "zod";
import type { createAdminSupabaseClient } from "@/lib/admin/server";

const sha256 = (bytes: Buffer | string) =>
  createHash("sha256").update(bytes).digest("hex");
export const sourceManifest = z
  .array(
    z
      .object({
        name: z
          .string()
          .min(5)
          .max(255)
          .regex(/^[^/\\\x00-\x1f]+\.(stl|obj|3mf|step|stp|iges|igs)$/i),
        conversion: z.string().max(128).optional(),
        size: z
          .number()
          .int()
          .positive()
          .max(50 * 1024 ** 2),
        digest: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .strict(),
  )
  .min(1)
  .max(100);
export const storedManifest = z
  .array(
    sourceManifest.element.extend({
      convertedDigest: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    }),
  )
  .min(1)
  .max(100);
export function convertedPath(owner: string, id: string, index: number) {
  return owner + "/studio-locked/" + id + ".converted-" + index + ".stl";
}
export type Manifest = z.infer<typeof sourceManifest>;
export function manifestDigest(files: Manifest) {
  return sha256(JSON.stringify(files.map((f) => [f.name, f.size, f.digest])));
}
export function originalPath(owner: string, id: string, index: number) {
  return owner + "/studio-locked/" + id + ".original-" + index + ".stl";
}
type Bucket = ReturnType<
  ReturnType<typeof createAdminSupabaseClient>["storage"]["from"]
>;
export async function verifyOriginal(
  bucket: Bucket,
  path: string,
  file: Manifest[number],
) {
  const { data: info, error } = await bucket.info(path);
  if (error || !info || Number(info.metadata?.size ?? info.size) !== file.size)
    throw Error("Original upload missing");
  const { data } = await bucket.download(path);
  if (!data || data.size !== file.size) throw Error("Original length mismatch");
  const bytes = Buffer.from(await data.arrayBuffer());
  if (sha256(bytes) !== file.digest) throw Error("Original digest mismatch");
  if (file.conversion) return; // Worker receipt and source digest checked by pricing before upload.
  if (!/\.stl$/i.test(file.name)) throw Error("Missing conversion receipt");
  const binary =
    bytes.length >= 134 && 84 + bytes.readUInt32LE(80) * 50 === bytes.length;
  if (
    !binary &&
    (!/^\s*solid\b/i.test(bytes.subarray(0, 256).toString()) ||
      !/\bendsolid\b/i.test(bytes.subarray(-1024).toString()))
  )
    throw Error("Invalid STL");
}
