"use server";
import { recordCheckout } from "@/lib/quote/studio-activity";
import { guestCheckoutEnabled } from "@/lib/quote/guest-controls";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { guestCart } from "@/lib/quote/studio-guest-cart";
import { guestOwner } from "@/lib/quote/studio-access";
import {
  convertedPath,
  originalPath,
  storedManifest,
} from "@/lib/quote/studio-sources";
import { guestAmounts } from "@/lib/quote/checkout";
import {
  orderPlates,
  finishGuestPayment,
  reconcileGuestPayment,
  trackingSecret,
} from "@/lib/quote/guest-payment";
import { studioPaymentMode } from "@/lib/payments/studio-mode";
import {
  createRazorpayOrder,
  getPublicRazorpayKeyId,
  verifyRazorpayCheckoutSignature,
} from "@/lib/payments/razorpay";
import { rateLimitCheck } from "@/lib/rate-limit";

const text = z.string().trim().min(2).max(120);
const schema = z.object({
  fullName: text,
  phone: z.string().regex(/^[6-9]\d{9}$/),
  email: z.string().trim().email().max(254).toLowerCase(),
  addressLine1: text,
  pincode: z.string().regex(/^[1-9]\d{5}$/),
  city: text,
  state: text,
  couponCode: z.string().trim().max(50),
  consent: z.literal("on"),
});

export async function reviewGuest(
  ids: string[],
  form: FormData,
  expected?: number,
) {
  try {
    if (!(await guestCheckoutEnabled())) throw Error();
    const cart = await guestCart();
    if (
      !cart ||
      !Array.isArray(ids) ||
      ids.length > 25 ||
      !(await rateLimitCheck("guest-checkout:" + cart.session, 60, 12)).success
    )
      throw Error();
    const contact = schema.parse(Object.fromEntries(form));
    const rows = ids.map((id) => {
      const row = cart.rows.find((r) => r.id === id);
      if (
        !row ||
        row.plate.version.model_metadata.storagePath !==
          cart.session + "/studio-locked/" + id + ".stl"
      )
        throw Error();
      return row.plate;
    });
    const calc = await guestAmounts(
      cart.session,
      { ...contact, quoteVersionIds: ids },
      rows,
    );
    const amount = calc.summary.amountPaise;
    if (expected !== amount) return { summary: calc.summary };
    const mode = studioPaymentMode("start");
    const bucket = createAdminSupabaseClient().storage.from("quote-models");
    // Locked objects were digest-verified on cart commit. Do not issue a
    // payment request for a cart whose production assets have gone missing.
    for (const { version } of rows) {
      const meta = version.model_metadata;
      const files = storedManifest.parse(meta.originals);
      const plate = await bucket.info(meta.storagePath);
      if (plate.error || !plate.data) throw Error("Missing plate");
      for (const [index, file] of files.entries()) {
        const info = await bucket.info(
          originalPath(cart.session, version.id, index),
        );
        if (
          info.error ||
          !info.data ||
          Number(info.data.metadata?.size ?? info.data.size) !== file.size
        )
          throw Error("Missing original");
        if (file.convertedDigest) {
          const model = await bucket.info(
            convertedPath(cart.session, version.id, index),
          );
          if (model.error || !model.data) throw Error("Missing converted STL");
        }
      }
    }
    const id = randomUUID();
    const remote = await createRazorpayOrder({
      amountPaise: amount,
      currency: "INR",
      receipt: "GS" + id,
      notes: { studio_guest: id },
    });
    if (
      !remote.id ||
      Number(remote.amount) !== amount ||
      remote.currency !== "INR"
    )
      throw Error();
    const { error } = await createAdminSupabaseClient().rpc(
      "begin_guest_purchase",
      {
        p_id: id,
        p_session: cart.session,
        p_order: remote.id,
        p_mode: mode,
        p_contact: contact,
        p_plates: orderPlates(rows, calc),
        p_summary: {
          ...calc.summary,
          couponCode: calc.couponCode,
          couponId: calc.couponId,
        },
      },
    );
    if (error) throw Error();
    recordCheckout(ids, remote.id, mode);
    return { purchase: id };
  } catch {
    return {
      error:
        "Check your delivery details and coupon, then refresh your cart before retrying. If payment was started, resume it from your cart.",
    };
  }
}

export async function resumeGuest(
  id: string,
  callback?: { paymentId: string; signature: string },
) {
  try {
    const owner = await guestOwner();
    if (
      !owner ||
      !z.string().uuid().safeParse(id).success ||
      !(await rateLimitCheck("guest-resume:" + owner, 60, 40)).success
    )
      throw Error();
    const { data: g, error } = await createAdminSupabaseClient()
      .from("studio_guest_purchases")
      .select(
        "provider_order,amount,contact,mode,paid_at,revoked_at,claimed_by",
      )
      .eq("id", id)
      .eq("session_id", owner.slice(6))
      .single();
    if (error || !g || g.revoked_at || g.claimed_by) throw Error();
    if (callback) {
      const { paymentId, signature } = callback;
      if (
        !verifyRazorpayCheckoutSignature({
          orderId: g.provider_order,
          paymentId,
          signature,
        })
      )
        throw Error();
      await finishGuestPayment(id, g.provider_order, paymentId);
    }
    const state =
      g.paid_at || callback
        ? "paid"
        : await reconcileGuestPayment(id, g.provider_order, g.mode);
    if (state === "pending")
      return {
        error:
          "Your earlier payment needs confirmation. Check its status before paying again.",
      };
    if (state === "paid")
      return { link: "/studio-track#" + id + "." + trackingSecret(id) };
    if (
      !(await guestCheckoutEnabled()) ||
      studioPaymentMode("start") !== g.mode
    )
      throw Error();
    return {
      session: {
        key: getPublicRazorpayKeyId(),
        order_id: g.provider_order,
        amount: g.amount,
        currency: "INR",
        name: "Flux3D",
        prefill: {
          name: g.contact.fullName,
          email: g.contact.email,
          contact: g.contact.phone,
        },
      },
    };
  } catch {
    return {
      error:
        "Payment confirmation is unavailable. Check the order status before paying again.",
    };
  }
}
