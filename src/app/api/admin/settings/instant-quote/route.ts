import { requireAdminRequest } from "@/lib/admin/request";
import { logAdminAction } from "@/lib/admin/auditLog";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { invalidateSettingsCache } from "@/lib/settings";
import { studioSettings } from "@/lib/quote/studio-settings";
import { settingsSchema } from "@/lib/quote/studio-pricing";

export async function PUT(request: Request) {
  const auth = await requireAdminRequest();
  if (auth.response) return auth.response;
  if (
    request.headers.get("origin") !== new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return new Response(null, { status: 403 });
  const input = await request.json().catch(() => null);
  const before = await studioSettings();
  const parsed = settingsSchema.safeParse({
    ...input?.settings,
    state: before.settings.state,
  });
  if (!parsed.success)
    return Response.json(
      { error: parsed.error.issues[0].message },
      { status: 400 },
    );
  const { state, ...values } = parsed.data;
  void state;
  values.cart_discount_tiers.sort((a, b) => a.minCartValue - b.minCartValue);
  if (input.updated !== before.updated)
    return Response.json(
      { error: "Settings changed. Reload before saving." },
      { status: 409 },
    );
  const { data, error } = await createAdminSupabaseClient()
    .from("business_settings")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", before.id)
    .eq("updated_at", before.updated)
    .select("updated_at")
    .single();
  if (error || !data)
    return Response.json(
      { error: "Could not save. Reload and retry." },
      { status: 409 },
    );
  invalidateSettingsCache();
  await logAdminAction({
    admin_id: auth.user.id,
    action: "update_studio_pricing",
    target_type: "setting",
    target_id: String(before.id),
    old_value: before.settings,
    new_value: values,
  });
  return Response.json({ updated: data.updated_at, settings: parsed.data });
}
