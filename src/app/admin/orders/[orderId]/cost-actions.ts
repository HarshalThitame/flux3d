"use server";

import { z } from "zod";
import {
  createAdminSupabaseClient,
  requireAdminUser,
} from "@/lib/admin/server";
import {
  costsSchema,
  studioRevenue,
  type Costs,
} from "@/lib/admin/studio-costs";

export async function studioCosts(groupId: string, input?: Costs) {
  const admin = await requireAdminUser();
  const db = createAdminSupabaseClient();
  const { data: rows, error } = await db
    .from("orders")
    .select(
      "id,user_id,provider_payment_id,payment_status,payment_amount_paise,payment_refund_status,payment_refund_amount_paise,quote_audit_snapshot,file_url,status",
    )
    .eq("group_id", z.string().uuid().parse(groupId));
  if (error) throw Error("Order lookup failed.");
  const lead = rows?.find((row) => row.payment_amount_paise > 0);
  const totals = rows && studioRevenue(rows);
  if (
    !lead?.provider_payment_id ||
    !totals ||
    rows.some((row) => row.user_id !== lead.user_id)
  )
    return null;
  if (input !== undefined) {
    const { error } = await db.from("studio_order_costs").insert({
      ...costsSchema.parse(input),
      lead_order_id: lead.id,
      recorded_by: admin.user.id,
    });
    if (error) throw Error("Costs were not saved.");
  }
  const { data, error: readError } = await db
    .from("studio_order_costs")
    .select("material,machine,labour,shipping,fees,other,recorded_at")
    .eq("lead_order_id", lead.id)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (readError) throw Error("Costs unavailable.");
  return {
    ...totals,
    costs: data ? costsSchema.strip().parse(data) : null,
    at: data?.recorded_at as string | undefined,
  };
}
