import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminRequest } from "@/lib/admin/request";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { enqueueOrderNotification } from "@/lib/whatsapp/order-notifications";

type Context = { params: Promise<{ orderId: string }> };

export async function GET(_req: Request, context: Context) {
  const auth = await requireAdminRequest();
  if ("response" in auth) return auth.response;
  const { orderId } = await context.params;
  if (!z.string().uuid().safeParse(orderId).success)
    return NextResponse.json({ error: "Invalid order." }, { status: 400 });
  const { data, error } = await createAdminSupabaseClient()
    .from("whatsapp_notification_jobs")
    .select("id,order_status,status,attempt_count,last_error")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false });
  if (error)
    return NextResponse.json(
      { error: "Could not load notifications." },
      { status: 500 },
    );
  return NextResponse.json({ notifications: data ?? [] });
}

export async function POST(req: Request, context: Context) {
  const auth = await requireAdminRequest();
  if ("response" in auth) return auth.response;
  const { orderId } = await context.params;
  const input = z
    .object({ status: z.string().min(1).max(60) })
    .safeParse(await req.json().catch(() => null));
  if (!input.success || !z.string().uuid().safeParse(orderId).success)
    return NextResponse.json(
      { error: "Invalid retry request." },
      { status: 400 },
    );
  const { status } = input.data;
  const { data: job, error } = await createAdminSupabaseClient()
    .from("whatsapp_notification_jobs")
    .select("status")
    .eq("order_id", orderId)
    .eq("order_status", status)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || job?.status !== "failed")
    return NextResponse.json(
      { error: "Only a failed notification can be retried." },
      { status: 409 },
    );
  if (!(await enqueueOrderNotification(orderId, status)))
    return NextResponse.json(
      {
        error: "Notification not queued. Check consent, template and cooldown.",
      },
      { status: 409 },
    );
  return NextResponse.json({ ok: true });
}
