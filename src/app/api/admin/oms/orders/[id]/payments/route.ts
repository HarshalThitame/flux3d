import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminUser } from "@/lib/admin/server";

// GET /api/admin/oms/orders/[id]/payments
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdminUser();
    const supabase = await createAdminClient();
    const { id } = await params;

    const { data, error } = await supabase
      .from("oms_payment_transactions")
      .select("*")
      .eq("order_id", id)
      .order("transaction_date", { ascending: false });

    if (error) throw error;
    return NextResponse.json({ transactions: data });
  } catch {
    return NextResponse.json(
      { error: "Could not load payments" },
      { status: 500 },
    );
  }
}

import { requireAdminRequest } from "@/lib/admin/request";
import {
  fetchRazorpayPayment,
  fetchRazorpayOrder,
  getRazorpayConfig,
} from "@/lib/payments/razorpay";
import { z } from "zod";

const fail = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });
const input = z.object({
  paymentMethod: z.enum([
    "upi",
    "cash",
    "bank_transfer",
    "razorpay",
    "card",
    "whatsapp_payment",
    "cod",
    "other",
  ]),
  referenceId: z.string().trim().max(128).optional(),
  notes: z.string().trim().max(2000).optional(),
  amount: z.union([z.number(), z.string()]).optional(),
  transactionDate: z.string().optional(),
  action: z.enum(["preview", "confirm"]).optional(),
  confirmation: z
    .object({
      match: z.enum(["order", "phone"]),
      due: z.number(),
      amountPaise: z.number(),
      id: z.string(),
      orderNumber: z.string(),
    })
    .optional(),
});
const captured = z.object({
  id: z.string(),
  amount: z.number().int().positive(),
  currency: z.literal("INR"),
  status: z.literal("captured"),
  captured: z.literal(true),
  amount_refunded: z.literal(0),
  refund_status: z.null().optional(),
  created_at: z.number().int().positive().max(9999999999),
  method: z.string().min(1),
  contact: z.string().nullish(),
  order_id: z
    .string()
    .regex(/^order_[a-zA-Z0-9]+$/)
    .nullish(),
  notes: z.union([z.record(z.string(), z.unknown()), z.tuple([])]).nullish(),
});
const problems: Record<string, string> = {
  "Payment already linked": "This payment is already linked to an order.",
  "Order mismatch": "Order reference or customer phone does not match.",
  "Payment exceeds balance": "Payment exceeds the outstanding balance.",
  "Order is closed or refunded":
    "Check this order’s status and refunds before recording a payment.",
  "Preview changed": "Order balance or match changed. Fetch again.",
  "Ledger mismatch":
    "The payment history and balance disagree. Nothing was saved.",
};

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminRequest();
  if (!auth.user) return auth.response ?? fail("Unauthorized", 401);
  const { id } = await params;
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !z.uuid().safeParse(id).success)
    return fail("Invalid payment request.");
  const b = parsed.data;
  const ref = b.referenceId || null;
  const preview = b.action === "preview";
  let amount = Number(b.amount);
  let date = b.transactionDate ? new Date(b.transactionDate) : new Date();
  let notes = b.notes || "";
  let verified = null;
  let summary = null;
  if (b.paymentMethod === "razorpay") {
    if (!ref || !/^pay_[a-zA-Z0-9]+$/.test(ref) || !b.action)
      return fail("Enter a Razorpay payment ID starting with pay_.");
    const config = getRazorpayConfig();
    if (
      !config?.paymentsEnabled ||
      config.environment !== "live" ||
      !config.keyId.startsWith("rzp_live_")
    )
      return fail(
        "Live Razorpay verification is unavailable. Check server configuration.",
        503,
      );
    try {
      const result = captured.safeParse(await fetchRazorpayPayment(ref));
      if (!result.success || result.data.id !== ref)
        return fail(
          "Only captured INR payments with no refunds can be recorded.",
          422,
        );
      const p = result.data;
      const order = p.order_id ? await fetchRazorpayOrder(p.order_id) : null;
      if (p.order_id && order?.id !== p.order_id)
        return fail("Could not verify the linked Razorpay order.", 409);
      const sources = [p.notes, order?.notes].filter(
        (n): n is Record<string, unknown> => !!n && !Array.isArray(n),
      );
      const numbers = new Set<string>();
      let orderId: string | null = null;
      for (const n of sources) {
        if (
          (n.order_type && n.order_type !== "oms_custom_order") ||
          (n.order_id && n.order_id !== id) ||
          (n.oms_order_id && n.oms_order_id !== id)
        )
          return fail("Payment belongs to a different order.", 409);
        if (n.order_id === id || n.oms_order_id === id) orderId = id;
        if (n.order_number) numbers.add(String(n.order_number));
      }
      if (numbers.size > 1) return fail("Conflicting order references.", 409);
      const phone = p.contact?.replace(/\D/g, "") || "";
      const confirm = b.confirmation;
      if (
        !preview &&
        (!confirm || confirm.id !== ref || confirm.amountPaise !== p.amount)
      )
        return fail("Fetch and review the payment again.", 409);
      if (confirm) numbers.add(confirm.orderNumber);
      if (numbers.size > 1)
        return fail("Order number changed. Fetch again.", 409);
      verified = {
        gatewayOrder: p.order_id,
        phone: /^(91|0)?[6-9]\d{9}$/.test(phone) ? phone.slice(-10) : null,
        orderId,
        orderNumber: [...numbers][0],
        confirmedMatch: confirm?.match,
        confirmedDue: confirm?.due,
      };
      amount = p.amount / 100;
      date = new Date(p.created_at * 1000);
      notes = ["Razorpay · " + p.method.toUpperCase(), notes]
        .filter(Boolean)
        .join(" — ");
      summary = {
        id: ref,
        method: p.method,
        amountPaise: p.amount,
        date: date.toISOString(),
        last4: phone.slice(-4),
      };
    } catch {
      return fail(
        "Unable to verify with Razorpay. Check the payment ID and retry.",
        502,
      );
    }
  } else {
    if (b.action || /^pay_/i.test(ref || ""))
      return fail("Select Razorpay and fetch this payment first.");
    if (
      !/^\d+(\.\d{1,2})?$/.test(String(b.amount)) ||
      amount <= 0 ||
      !Number.isFinite(amount) ||
      isNaN(date.getTime())
    )
      return fail("Enter a valid positive amount and date.");
  }
  const { data, error } = await createAdminClient().rpc("oms_payment_entry", {
    p_order: id,
    p_actor: auth.user.id,
    p_method: b.paymentMethod,
    p_amount: amount,
    p_reference: ref,
    p_notes: notes || null,
    p_date: date.toISOString(),
    p_preview: preview,
    p_verified: verified,
  });
  if (error) {
    if (error.code === "23505") return fail("Payment already recorded.", 409);
    if (error.code === "P0002") return fail("Order not found.", 404);
    return fail(
      problems[error.message] ||
        "Could not verify payment history. Refresh before retrying.",
      409,
    );
  }
  return preview
    ? NextResponse.json({ preview: { ...summary, ...data } })
    : NextResponse.json(data, { status: 201 });
}
