import "server-only";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { z } from "zod";

export const controlsSchema = z.object({
  slicing: z.boolean(),
  checkout: z.boolean(),
  tracking: z.boolean(),
  file_mb: z.number().int().min(1).max(50),
  hourly: z.number().int().min(1).max(60),
  guest_active: z.number().int().min(1).max(4),
  account_active: z.number().int().min(1).max(8),
  account_hourly: z.number().int().min(1).max(120),
  session_hours: z.number().int().min(1).max(24),
  formats: z.array(z.enum(["obj", "3mf", "step", "iges"])).max(4),
});
export async function guestControls() {
  const { data, error } = await createAdminSupabaseClient()
    .from("studio_guest_controls")
    .select("*")
    .eq("singleton", true)
    .single();
  if (error) throw Error("Guest settings unavailable");
  return controlsSchema.parse(data);
}
export async function guestCheckoutEnabled() {
  return (
    process.env.FLUX_STUDIO_GUEST_CHECKOUT === "1" &&
    (await guestControls()).checkout
  );
}
