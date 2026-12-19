"use server";
import { getCurrentUserProfile } from "@/lib/auth/server";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { trackedPurchase } from "@/lib/quote/guest-payment";

export async function claimStudioOrder(proof: string) {
  const auth = await getCurrentUserProfile();
  if (!auth) return "login";
  const [id, token] = proof.split(".");
  if (!(await trackedPurchase(id, token))) return "unavailable";
  const { data, error } = await createAdminSupabaseClient().rpc(
    "claim_studio_purchase",
    { p_id: id, p_user: auth.user.id },
  );
  return !error && data === true ? "claimed" : "unavailable";
}
