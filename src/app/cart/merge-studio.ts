"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { getCurrentUserProfile } from "@/lib/auth/server";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { guestCart } from "@/lib/quote/studio-guest-cart";
import { convertedPath, originalPath } from "@/lib/quote/studio-sources";

export async function mergeStudioCart() {
  const auth = await getCurrentUserProfile();
  if (!auth) redirect("/login?next=%2Fcart");
  const cart = await guestCart();
  if (!cart?.rows.length) redirect("/cart");
  const db = createAdminSupabaseClient();
  const destination = auth.user.id;
  if (destination === cart.session) redirect("/cart?transfer=failed");
  const { data: claim, error } = await db
    .from("studio_guest_sessions")
    .update({ transfer_to: destination })
    .eq("id", cart.session)
    .or("transfer_to.is.null,transfer_to.eq." + destination)
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();
  if (error || !claim) redirect("/cart?transfer=failed");
  const bucket = db.storage.from("quote-models");
  const transferred: string[] = [];
  async function copy(from: string, to: string, digest: string) {
    transferred.push(from);
    const { error } = await bucket.copy(from, to);
    if (!error) return;
    // A retry may already have copied this immutable object.
    const { data } = await bucket.download(to);
    if (
      !data ||
      data.size > 50 * 1024 ** 2 ||
      createHash("sha256")
        .update(Buffer.from(await data.arrayBuffer()))
        .digest("hex") !== digest
    )
      throw Error("Unable to transfer a production file.");
  }
  try {
    for (const { id, plate } of cart.rows) {
      const meta = plate.version.model_metadata;
      const suffix = "/studio-locked/" + id + ".stl";
      if (meta.storagePath !== cart.session + suffix)
        throw Error("Invalid source");
      await copy(meta.storagePath, destination + suffix, meta.digest);
      for (const [index, file] of meta.originals.entries()) {
        await copy(
          originalPath(cart.session, id, index),
          originalPath(destination, id, index),
          file.digest,
        );
        if (file.convertedDigest) {
          await copy(
            convertedPath(cart.session, id, index),
            convertedPath(destination, id, index),
            file.convertedDigest,
          );
        }
      }
    }
    const result = await db.rpc("merge_guest_project", {
      session_key: cart.session,
      destination,
      copied_ids: cart.rows.map((r) => r.id),
    });
    if (result.error) throw Error("Unable to transfer this cart.");
  } catch {
    redirect("/cart?transfer=failed");
  }
  // The RPC atomically moves ownership and retires the guest session.
  // Only remove the old guest copies after the account cart is committed.
  for (let i = 0; i < transferred.length; i += 100) {
    const result = await bucket
      .remove(transferred.slice(i, i + 100))
      .catch(() => null);
    if (!result || result.error)
      console.error("Studio guest transfer cleanup incomplete");
  }
  redirect("/cart");
}
