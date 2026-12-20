import "server-only";
import { after } from "next/server";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { getCurrentUserProfile } from "@/lib/auth/server";
import { z } from "zod";

export async function isStudioOperator() {
  const auth = await getCurrentUserProfile();
  return Boolean(
    auth?.profile.isAdmin && auth.user.id === process.env.FLUX_STUDIO_OWNER_ID,
  );
}

// Never await analytics on the payment, upload or slicing path.
export function recordStudio(
  req: Request,
  actor: string | null,
  kind: string,
  detail: object = {},
  key?: string,
) {
  if (!process.env.FLUX_STUDIO_OWNER_ID) return;
  const journey = req.headers.get("x-iq-journey");
  if (!journey || !z.string().uuid().safeParse(journey).success) return;
  const at = new Date().toISOString();
  try {
    after(async () => {
      try {
        const { error } = await createAdminSupabaseClient()
          .from("iq_events")
          .insert({
            journey,
            actor,
            kind,
            detail,
            at,
            dedupe: key ? kind + ":" + key : null,
          });
        if (error && error.code !== "23505")
          console.warn("Studio activity unavailable", error.code);
      } catch {
        console.warn("Studio activity unavailable");
      }
    });
  } catch {
    /* no request context */
  }
}

export function recordCheckout(ids: string[], order: string, mode: string) {
  if (!process.env.FLUX_STUDIO_OWNER_ID) return;
  try {
    after(async () => {
      try {
        const { error } = await createAdminSupabaseClient()
          .from("iq_checkout")
          .insert(
            ids.map((version_id) => ({
              version_id,
              provider_order: order,
              mode,
            })),
          );
        if (error)
          console.warn("Studio checkout activity unavailable", error.code);
      } catch {
        console.warn("Studio checkout activity unavailable");
      }
    });
  } catch {
    /* outside request */
  }
}
