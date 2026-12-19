import "server-only";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { settingsSchema } from "./studio-pricing";

export async function studioSettings() {
  const { data, error } = await createAdminSupabaseClient()
    .from("business_settings")
    .select(
      "id,updated_at,state,studio_options,overhead_percent,margin_percentage,material_markup_percent,minimum_order_value,post_processing_multipliers,cart_discount_enabled,cart_discount_tiers,gst_enabled,gst_inclusive_pricing,cgst_percent,sgst_percent,delivery_charge_threshold,default_delivery_charge",
    )
    .is("deleted_at", null)
    .single();
  if (error || !data) throw Error("Pricing settings unavailable");
  return {
    id: data.id,
    updated: data.updated_at,
    settings: settingsSchema.parse(data),
  };
}
