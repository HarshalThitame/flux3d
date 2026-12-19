import "server-only";
import { guestControls } from "./guest-controls";
import { createHmac } from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { studioPaymentMode } from "@/lib/payments/studio-mode";
import {
  fetchRazorpayOrderPayments,
  fetchRazorpayPayment,
} from "@/lib/payments/razorpay";
import { safeHashEqual } from "@/lib/shop/guest-access";
import { distribute } from "./studio-pricing";
import type { guestAmounts } from "./checkout";
import type { GuestPlate } from "./studio-guest-cart";

export function trackingSecret(id: string) {
  const key =
    process.env.FLUX_STUDIO_TRACKING_KEY || process.env.FLUX_STUDIO_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) throw Error("Missing Studio secret");
  return createHmac("sha256", Buffer.from(key, "hex"))
    .update("guest-order-v1:" + id)
    .digest("base64url");
}

export async function trackedPurchase(id: string, token: string) {
  if (
    !/^[a-f0-9-]{36}$/.test(id) ||
    !/^[\w-]{43}$/.test(token) ||
    !safeHashEqual(trackingSecret(id), token)
  )
    return null;
  if (!(await guestControls()).tracking) return null;
  const { data, error } = await createAdminSupabaseClient()
    .from("studio_guest_purchases")
    .select("id,amount,paid_at")
    .eq("id", id)
    .is("revoked_at", null)
    .is("claimed_by", null)
    .not("paid_at", "is", null)
    .maybeSingle();
  return error ? null : data;
}

// Only called after the server has bound the order to the current guest.
// Never reopen the widget while a previous authorization may still settle.
export async function reconcileGuestPayment(
  id: string,
  orderId: string,
  mode: string,
) {
  if (studioPaymentMode("verify") !== mode)
    throw Error("Payment mode mismatch");
  const { items, count } = await fetchRazorpayOrderPayments(orderId);
  if (
    !Array.isArray(items) ||
    count !== items.length ||
    items.some((payment) => payment.order_id !== orderId)
  )
    throw Error("Payment history unavailable");
  const captures = items.filter((payment) => payment.status === "captured");
  if (captures.length === 1) {
    await finishGuestPayment(id, orderId, captures[0].id);
    return "paid";
  }
  return items.every((payment) => payment.status === "failed")
    ? "retry"
    : "pending";
}

export async function finishGuestPayment(
  id: string,
  orderId: string,
  paymentId: string,
) {
  const mode = studioPaymentMode("verify");
  if (!orderId || !paymentId || !/^pay_[a-zA-Z0-9]+$/.test(paymentId))
    throw Error("Invalid payment");
  const db = createAdminSupabaseClient();
  const { data: g, error } = await db
    .from("studio_guest_purchases")
    .select("amount,mode,provider_order,payment_id")
    .eq("id", id)
    .single();
  if (
    error ||
    !g ||
    g.mode !== mode ||
    g.provider_order !== orderId ||
    (g.payment_id && g.payment_id !== paymentId)
  )
    throw Error("Mismatched purchase");
  if (g.payment_id === paymentId) return;
  const p = await fetchRazorpayPayment(paymentId);
  if (
    p.order_id !== orderId ||
    p.id !== paymentId ||
    p.status !== "captured" ||
    p.currency !== "INR" ||
    p.amount !== g.amount
  )
    throw Error("Payment not confirmed");
  const saved = await db.rpc("finish_guest_purchase", {
    p_id: id,
    p_order: orderId,
    p_payment: paymentId,
    p_amount: g.amount,
    p_mode: mode,
  });
  if (saved.error) throw Error("Unable to confirm order");
}

export function orderPlates(
  rows: GuestPlate[],
  calc: Awaited<ReturnType<typeof guestAmounts>>,
) {
  const { summary: s, weights, tierShares, tax } = calc;
  const discounted = weights.map((v, i) => v - tierShares[i]);
  const coupons = distribute(s.couponDiscountPaise, discounted);
  const adjustment = distribute(s.minimumPaise, weights);
  const bases = discounted.map((v, i) => v - coupons[i] + adjustment[i]);
  const taxes = distribute(s.taxPaise, bases);
  const central = distribute(tax.cgst, taxes);
  const delivery = distribute(s.deliveryPaise, weights);
  return rows.map((plate, i) => {
    const { item, version: v } = plate;
    const metrics = v.authoritative_metrics;
    const price = bases[i] + (s.inclusive ? 0 : taxes[i]);
    const total = price + delivery[i];
    const snapshot = v.pricing_snapshot as unknown as Record<string, number>;
    const settlement = {
      total,
      minimum: adjustment[i],
      inclusive: s.inclusive,
      cgst: central[i],
      sgst: tax.igst ? 0 : taxes[i] - central[i],
      igst: tax.igst ? taxes[i] : 0,
    };
    return {
      id: v.id,
      plate,
      order: {
        file_url: v.model_metadata.storagePath,
        material: item.material,
        color: item.color,
        infill: item.infill,
        layer_height: item.layerHeight,
        supports: item.supports,
        quantity: v.config.quantity,
        delivery_charge: delivery[i] / 100,
        total_price: weights[i] / 100,
        price: price / 100,
        grand_total: total / 100,
        estimated_time: item.estimatedTime,
        cart_discount: tierShares[i] / 100,
        coupon_discount: coupons[i] / 100,
        consumed_material_grams: metrics.billableMaterialGrams,
        finished_weight_grams: metrics.finishedPartWeightGrams,
        slicer_time_seconds: metrics.elapsedSeconds,
        normalized_dimensions_mm: item.dimensions,
        quote_profile_versions: v.profile_versions,
        quote_audit_snapshot: {
          pricing: { fileName: item.fileName, settlement },
        },
        material_cost: 0,
        machine_cost: 0,
        post_processing_charges: snapshot.postProcessingPaise / 100,
        overhead_amount: 0,
        margin_amount: 0,
        subtotal: weights[i] / 100,
      },
    };
  });
}
