import "server-only";
import { getCurrentUserProfile } from "@/lib/auth/server";

import { cookies } from "next/headers";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import {
  generateGuestAccessToken,
  hashGuestAccessToken,
} from "@/lib/shop/guest-access";

export function studioEnabled() {
  return (
    process.env.FLUX_STUDIO_PUBLIC === "1" &&
    /^[a-f0-9]{64}$/.test(process.env.FLUX_STUDIO_KEY ?? "")
  );
}

export async function studioOwner() {
  const auth = await getCurrentUserProfile();
  return auth && (studioEnabled() || auth.profile.isAdmin)
    ? auth.user.id
    : null;
}

export function guestSlicing() {
  return studioEnabled() && process.env.FLUX_STUDIO_GUEST_SLICING === "1";
}

export async function guestOwner(issue = false, hours = 24) {
  if (!guestSlicing()) return null;
  const secure = process.env.NODE_ENV === "production";
  const name = secure ? "__Host-flux-studio" : "flux-studio-dev";
  const jar = await cookies();
  const token = jar.get(name)?.value;
  const db = createAdminSupabaseClient();
  if (token && /^[a-zA-Z0-9_-]{43}$/.test(token)) {
    const { data, error } = await db
      .from("studio_guest_sessions")
      .select("id")
      .eq("digest", hashGuestAccessToken(token))
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (error) throw Error("Guest session unavailable");
    if (data) return "guest:" + data.id;
  }
  if (!issue) return null;
  const fresh = generateGuestAccessToken();
  const { data, error } = await db
    .from("studio_guest_sessions")
    .insert({
      digest: hashGuestAccessToken(fresh),
      ...(hours < 24
        ? { expires_at: new Date(Date.now() + hours * 3600000).toISOString() }
        : {}),
    })
    .select("id")
    .single();
  if (error || !data) throw Error("Guest session unavailable");
  jar.set(name, fresh, {
    secure,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: hours * 3600,
  });
  return "guest:" + data.id;
}

export async function studioSlot(
  owner: string,
  action: "direct" | "convert" | "reserve" | "submit" | "release",
  ticket: string,
) {
  const { data, error } = await createAdminSupabaseClient().rpc(
    "studio_job_slot",
    {
      actor: owner,
      action,
      ticket,
    },
  );
  if (error) throw Error("Studio queue unavailable");
  return data === true;
}

export async function queuedStudioJobs(owner: string) {
  const { data, error } = await createAdminSupabaseClient()
    .from("studio_job_slots")
    .select("owner_key,job_id,submitted_at")
    .gt("deadline", new Date().toISOString())
    .limit(24);
  if (error || !data) throw Error("Studio queue unavailable");
  // At capacity, recover abandoned jobs even if their owners never return.
  return data.filter(
    (row) =>
      row.submitted_at && (row.owner_key === owner || data.length === 24),
  );
}
