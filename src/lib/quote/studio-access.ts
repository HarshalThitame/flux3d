import "server-only";
import { getCurrentUserProfile } from "@/lib/auth/server";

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
