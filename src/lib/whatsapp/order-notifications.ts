import { canNotifyOrder } from "./order-consent";
import { createAdminSupabaseClient } from "@/lib/admin/server";

export async function enqueueOrderNotification(
  orderId: string,
  newStatus: string,
): Promise<boolean> {
  const supabase = createAdminSupabaseClient();

  // 1. Get the notification template for this status
  const { data: notificationDef, error: defError } = await supabase
    .from("order_status_notifications")
    .select("*")
    .eq("order_status", newStatus)
    .eq("is_active", true)
    .maybeSingle();

  if (defError) {
    console.error(
      `[whatsapp-notify] Error fetching notification config for ${newStatus}:`,
      defError,
    );
    return false;
  }

  // If no active template mapped for this status, do nothing (safe default)
  if (!notificationDef) return false;

  // 2. Resolve the order and customer information
  // Fetching main order row to get user contact info.
  // We assume orders table has phone, full_name, etc.
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select(
      "id, group_id, order_number, phone, full_name, total_price, payment_amount_paise, user_id, updated_at",
    )
    .eq("id", orderId)
    .maybeSingle();

  if (orderError || !order) {
    console.error(
      `[whatsapp-notify] Error fetching order ${orderId}:`,
      orderError,
    );
    return false;
  }

  if (!order.phone) {
    console.log(
      `[whatsapp-notify] Skip sending for order ${orderId} - no phone number`,
    );
    return false;
  }

  if (!(await canNotifyOrder(order.user_id, order.phone))) return false;

  // 4. Component 5: Idempotency & Cooldown Guard
  // Check notification_jobs for this exact order_id + order_status combination
  // If one exists and is pending or sent, skip.
  // Also respect the cooldown across failures.
  const cooldownWindow = new Date(
    Date.now() - notificationDef.cooldown_minutes * 60000,
  ).toISOString();

  const { data: existingJobs, error: jobsError } = await supabase
    .from("whatsapp_notification_jobs")
    .select("*")
    .eq("order_id", orderId)
    .eq("order_status", newStatus)
    .gte("created_at", cooldownWindow);

  if (jobsError) {
    console.error(
      `[whatsapp-notify] Error checking job idempotency for ${orderId}:`,
      jobsError,
    );
    return false;
  }

  if (existingJobs && existingJobs.length > 0) {
    const hasSuccessfulOrPending = existingJobs.some(
      (job) => job.status === "sent" || job.status === "pending",
    );
    if (hasSuccessfulOrPending) {
      console.log(
        `[whatsapp-notify] Idempotency guard: notification already sent or pending for order ${orderId} status ${newStatus}`,
      );
      return false;
    }
    // If it's a recent failure, the cooldown guard still prevents it because it's in existingJobs.
    console.log(
      `[whatsapp-notify] Cooldown guard: notification attempted recently for order ${orderId} status ${newStatus}`,
    );
    return false;
  }

  // A group can be opened through any plate. Use the single captured amount.
  let amount =
    order.payment_amount_paise > 0
      ? order.payment_amount_paise / 100
      : order.total_price || 0;
  if (order.group_id && !order.payment_amount_paise) {
    const { data: lead, error } = await supabase
      .from("orders")
      .select("payment_amount_paise")
      .eq("group_id", order.group_id)
      .eq("user_id", order.user_id)
      .gt("payment_amount_paise", 0)
      .maybeSingle();
    if (error) return false;
    if (lead) amount = lead.payment_amount_paise / 100;
  }

  // 5. Enqueue the send job
  const payload = {
    template_name: notificationDef.template_name,
    template_language: notificationDef.template_language,
    phone: order.phone,
    customer_name: order.full_name || "Customer",
    order_number: order.order_number || order.group_id?.slice(0, 8) || orderId,
    amount,
    eta: "", // Extendable
  };

  const { error: insertError } = await supabase
    .from("whatsapp_notification_jobs")
    .insert({
      order_id: orderId,
      order_status: newStatus,
      payload,
      status: "pending",
    });

  if (insertError) {
    console.error(
      `[whatsapp-notify] Failed to enqueue job for order ${orderId}:`,
      insertError,
    );
  }
  return !insertError;
}
