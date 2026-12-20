"use client";

import { useEffect, useState } from "react";
import { previewStudioCart } from "@/app/cart/delivery/actions";
import type { CartItem, CartSummary } from "@/lib/cart/types";

type Result = Awaited<ReturnType<typeof previewStudioCart>>;
export function useStudioSummary(
  items: CartItem[],
  base: CartSummary,
  state = "",
  pincode = "",
  requireDestination = false,
) {
  const active = items.some((i) => i.studio);
  const pendingAddress =
    active &&
    requireDestination &&
    (!state.trim() || !/^\d{6}$/.test(pincode.trim()));
  const key =
    active && !pendingAddress
      ? JSON.stringify({
          quoteVersionIds: items.map((i) => i.quoteVersionId),
          couponCode: base.appliedCoupon?.code,
          offerId: base.appliedOffer?.id,
          state,
          pincode,
        })
      : "";
  const [response, setResponse] = useState<{ key: string; result: Result }>();
  useEffect(() => {
    if (!key) return;
    let live = true;
    const timer = setTimeout(
      () => {
        previewStudioCart({
          fullName: "",
          phone: "",
          addressLine1: "",
          city: "",
          ...JSON.parse(key),
        })
          .then((result) => {
            if (live) setResponse({ key, result });
          })
          .catch(() => {
            if (live)
              setResponse({
                key,
                result: { error: "Unable to verify totals. Please refresh." },
              });
          });
      },
      !pincode || /^\d{6}$/.test(pincode) ? 0 : 350,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, pincode]);
  const result = response?.key === key ? response.result : null;
  const q = result?.summary;
  const summary = q
    ? {
        ...base,
        itemsTotal: q.subtotalPaise / 100,
        cartDiscountPercent: q.percent,
        cartDiscountAmount: q.discountPaise / 100,
        couponDiscountAmount: q.couponDiscountPaise / 100,
        offerDiscountAmount: q.offerDiscountPaise / 100,
        deliveryCharge: q.deliveryPaise / 100,
        finalPrice: (q.amountPaise - q.deliveryPaise) / 100,
        grandTotal: q.amountPaise / 100,
      }
    : base;
  return {
    summary,
    verified: q,
    notice: pendingAddress
      ? "Enter your state and 6-digit pincode to see delivery and total."
      : active && !q
        ? (result?.error ?? "Checking your total…")
        : "",
  };
}
