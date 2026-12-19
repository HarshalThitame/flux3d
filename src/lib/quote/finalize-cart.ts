import "server-only";
import { studioPaymentMode } from "@/lib/payments/studio-mode";
import type { PaymentAttemptRecord } from "@/lib/payments/types";
import { revalidatePath } from "next/cache";
import { formatOrderNumber, normalizePhone } from "@/lib/orders";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import {
  isMissingSupabaseTableError,
  ORDERS_TABLE_UNAVAILABLE_MESSAGE,
} from "@/lib/quote/supabase-errors";
import { normalizeOwnedStoragePath } from "@/lib/quote/storage-path";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { roundMoney } from "@/lib/quote/pricing-waterfall";
import { trackFeatureUsage } from "@/lib/tracking/featureTracker";
import { logQuoteEvent } from "@/lib/quote/audit";
import {
  sendOrderPlacedCustomer,
  sendOrderPlacedAdmin,
} from "@/lib/email/triggers";
import { notifyWhatsAppOrderConfirmed } from "@/lib/whatsapp/notifications";
import { reportError } from "@/lib/error-handling";
import { getQuoteCapture, markQuoteCapturePaid } from "@/lib/quote/capture";
import { fetchRazorpayPayment } from "@/lib/payments/razorpay";
import { confirmStudioAttempt } from "@/lib/payments/studio-attempt";
import { notifyPaymentCaptured } from "@/lib/payments/email-triggers";
import { sendCapiEvents, buildPurchaseEvent } from "@/lib/meta/conversions-api";
import { generateEventId } from "@/lib/meta/event-utils";
import { normalizeNumber, allocateAmount } from "@/lib/quote/cart-amounts";

type Checkout = {
  reference: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
};
type Buyer = { user: { id: string }; profile: { email: string; name: string } };
type Result = { orderId: string; orderNumber: string; itemCount: number };

// Called only from the verified webhook processor. Never expose as a server action.
export async function recoverStudioPayment(
  attempt: PaymentAttemptRecord,
  orderId: string,
  paymentId: string,
) {
  if (
    !attempt.customer_id ||
    attempt.provider !== "razorpay" ||
    attempt.internal_order_type !== "custom_quote" ||
    attempt.metadata?.studio_checkout !== true ||
    !attempt.internal_order_id.startsWith("QCAP-") ||
    !orderId ||
    attempt.provider_order_id !== orderId ||
    !paymentId ||
    (attempt.provider_payment_id && attempt.provider_payment_id !== paymentId)
  )
    throw Error("Studio webhook does not match the checkout.");
  const { data: profile, error } = await createAdminSupabaseClient()
    .from("profiles")
    .select("name, full_name, email")
    .eq("id", attempt.customer_id)
    .single();
  if (error || !profile) throw Error("Could not load Studio buyer.");
  return finalizeCartPayment(
    {
      reference: attempt.internal_order_id,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
    },
    {
      user: { id: attempt.customer_id },
      profile: {
        email: profile.email ?? "",
        name: profile.name || profile.full_name || "Customer",
      },
    },
    attempt.id,
  );
}

// Browser callers verify the checkout signature before entering this server-only module.
// Both paths independently verify the provider capture and all persisted bindings.
export async function finalizeCartPayment(
  params: Checkout,
  auth: Buyer,
  webhookAttempt?: string,
  retry = true,
): Promise<Result> {
  const capture = await getQuoteCapture(params.reference);
  if (!capture) throw new Error("Quote capture not found.");
  if (capture.status !== "pending" && capture.status !== "paid")
    throw new Error("Capture is not in pending state.");
  if (capture.userId !== auth.user.id) throw new Error("Unauthorized.");
  if (
    !capture.razorpayOrderId ||
    capture.razorpayOrderId !== params.razorpayOrderId
  ) {
    throw new Error("Payment order does not match this quote capture.");
  }

  if (webhookAttempt && capture.paymentAttemptId !== webhookAttempt)
    throw Error("Studio payment attempt mismatch.");
  const razorpayPayment = await fetchRazorpayPayment(params.razorpayPaymentId);
  if (razorpayPayment.order_id !== params.razorpayOrderId) {
    throw new Error("Payment provider order does not match this checkout.");
  }
  if (
    razorpayPayment.id !== params.razorpayPaymentId ||
    razorpayPayment.currency !== capture.currency ||
    capture.currency !== "INR"
  )
    throw Error("Payment details do not match the quote.");
  const isCaptured = razorpayPayment.status === "captured";
  const isAuthorized = razorpayPayment.status === "authorized";
  if (!isCaptured && !isAuthorized) {
    throw new Error(
      `Payment is not confirmed. Status: ${razorpayPayment.status}`,
    );
  }

  if (razorpayPayment.amount !== capture.amountPaise) {
    throw new Error("Payment amount does not match the order total.");
  }

  const adminSupabase = createAdminSupabaseClient();
  const supabase = webhookAttempt
    ? adminSupabase
    : await createServerSupabaseClient();
  const pricingData = capture.pricingData as Record<string, unknown>;
  const addressData = capture.addressData as Record<string, unknown>;
  const itemsData = (pricingData.items ?? []) as Array<Record<string, unknown>>;
  const studioPayment = itemsData.some((item) => !!item.settlement);
  if (
    webhookAttempt &&
    (!studioPayment || !itemsData.every((item) => item.settlement))
  )
    throw Error("Only Studio checkouts support payment recovery.");
  let testStudio = false;
  if (studioPayment) {
    const mode = studioPaymentMode("verify");
    testStudio = mode === "test";
    if (
      capture.configData?.paymentMode &&
      capture.configData.paymentMode !== mode
    )
      throw Error("Payment mode changed. Please do not pay again.");
    const totals = itemsData.map(
      (item) => (item.settlement as { total?: number })?.total,
    );
    if (
      totals.some(
        (n) => typeof n !== "number" || !Number.isSafeInteger(n) || n < 0,
      ) ||
      totals.reduce<number>((sum, n) => sum + (n ?? 0), 0) !==
        capture.amountPaise
    )
      throw Error("Studio plate totals do not match this payment.");
  }
  if (studioPayment && !isCaptured)
    throw Error(
      "Payment is awaiting capture. Check again without paying twice.",
    );
  const couponDiscountShares = allocateAmount(
    Number(pricingData.couponDiscountAmount ?? 0),
    itemsData.map((item) => Number(item.totalPrice ?? 0)),
  );
  const offerDiscountShares = allocateAmount(
    Number(pricingData.offerDiscountAmount ?? 0),
    itemsData.map((item) => Number(item.totalPrice ?? 0)),
  );
  const quoteVersionIds = itemsData.map((item) =>
    String(item.quoteVersionId ?? ""),
  );
  if (
    itemsData.length === 0 ||
    new Set(quoteVersionIds).size !== quoteVersionIds.length ||
    quoteVersionIds.some((id) => !/^[0-9a-f-]{36}$/i.test(id))
  ) {
    throw new Error(
      "Cart capture does not contain authoritative quote versions.",
    );
  }
  if (studioPayment) {
    await confirmStudioAttempt({
      webhook: !!webhookAttempt,
      reference: capture.reference,
      owner: auth.user.id,
      orderId: params.razorpayOrderId,
      paymentId: params.razorpayPaymentId,
      amountPaise: capture.amountPaise,
      method: razorpayPayment.method,
    });
  }
  const convertPaidCart = async (orderId: string) => {
    const { error: cartConvertError } = await adminSupabase
      .from("cart_items")
      .update({ status: "converted", converted_to_order_id: orderId })
      .eq("user_id", auth.user.id)
      .eq("cart_type", "quote")
      .in("payload->>quoteVersionId", quoteVersionIds)
      .eq("status", "active");

    if (cartConvertError) {
      reportError(cartConvertError, "Failed to mark quote cart converted", {
        module: "cart",
        level: "warn",
      });
    }
  };
  const { data: payableQuotes, error: payableQuotesError } = await adminSupabase
    .from("quote_versions")
    .select("id, status, user_id, expires_at, order_id")
    .eq("user_id", auth.user.id)
    .in("id", quoteVersionIds);
  const { data: paymentOrders, error: existingQuoteOrdersError } =
    await adminSupabase
      .from("orders")
      .select("id, serial_number, created_at, quote_version_id, group_id")
      .eq("user_id", auth.user.id)
      .eq("provider_order_id", params.razorpayOrderId)
      .eq("provider_payment_id", params.razorpayPaymentId)
      .eq("payment_status", "paid")
      .in("quote_version_id", quoteVersionIds);
  if (existingQuoteOrdersError)
    throw new Error(existingQuoteOrdersError.message);
  const firstExistingOrder = paymentOrders?.[0];
  if (firstExistingOrder) {
    // Provider identifiers are unique in orders. Only the lead order owns the charge.
    const existingQuoteOrders = [firstExistingOrder];
    if (quoteVersionIds.length > 1) {
      if (!firstExistingOrder.group_id) throw Error("Missing payment group.");
      const remaining = quoteVersionIds.filter(
        (id) => id !== firstExistingOrder.quote_version_id,
      );
      const { data: siblings, error } = await adminSupabase
        .from("orders")
        .select("id, serial_number, created_at, quote_version_id, group_id")
        .eq("group_id", firstExistingOrder.group_id)
        .eq("user_id", auth.user.id)
        .eq("payment_status", "paid")
        .is("provider_order_id", null)
        .is("provider_payment_id", null)
        .in("quote_version_id", remaining);
      if (error || !siblings || siblings.length !== remaining.length)
        throw Error("Could not confirm every paid plate. Verify again.");
      existingQuoteOrders.push(...siblings);
    }
    // A previous verification can stop after inserting orders but before binding every plate.
    if (payableQuotesError || !payableQuotes)
      throw Error("Could not verify the paid quotes.");
    for (const order of existingQuoteOrders) {
      const quote = payableQuotes.find((q) => q.id === order.quote_version_id);
      if (quote?.status === "accepted" && quote.order_id === order.id) continue;
      if (quote?.status !== "approved")
        throw Error("Could not match this payment to its quote.");
      const { error, data } = await adminSupabase
        .from("quote_versions")
        .update({
          order_id: order.id,
          status: "accepted",
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", auth.user.id)
        .eq("id", quote.id)
        .eq("status", "approved")
        .select("id")
        .single();
      if (error || !data) {
        const { data: bound } = await adminSupabase
          .from("quote_versions")
          .select("id")
          .eq("id", quote.id)
          .eq("user_id", auth.user.id)
          .eq("order_id", order.id)
          .eq("status", "accepted")
          .maybeSingle();
        if (!bound)
          throw Error("Could not confirm this paid quote. Verify again.");
      }
    }
    const firstExistingOrderNumber = formatOrderNumber(
      firstExistingOrder.serial_number,
      firstExistingOrder.created_at,
    );
    const { data: attemptRow } = await adminSupabase
      .from("payment_attempts")
      .select("id")
      .eq("provider_order_id", params.razorpayOrderId)
      .maybeSingle();
    if (capture.status !== "paid")
      await markQuoteCapturePaid({
        reference: capture.reference,
        razorpayOrderId: params.razorpayOrderId,
        paymentAttemptId: attemptRow?.id ?? capture.paymentAttemptId ?? "",
        orderId: firstExistingOrder.id,
      });
    await convertPaidCart(firstExistingOrder.id);
    return {
      orderId: firstExistingOrder.id,
      orderNumber: testStudio
        ? "TEST-" + firstExistingOrderNumber
        : firstExistingOrderNumber,
      itemCount: existingQuoteOrders.length,
    };
  }
  if (
    !retry ||
    capture.status !== "pending" ||
    payableQuotesError ||
    !payableQuotes ||
    payableQuotes.length !== quoteVersionIds.length ||
    payableQuotes.some(
      (quote) =>
        quote.status !== "approved" ||
        !quote.expires_at ||
        new Date(quote.expires_at).getTime() <=
          (studioPayment ? Date.parse(capture.createdAt) : Date.now()),
    )
  ) {
    throw new Error("A quote version is no longer eligible for checkout.");
  }

  const normalizedPhone = normalizePhone((addressData.phone as string) ?? "");
  const trimmedAddress = {
    full_name: (addressData.fullName as string)?.trim() ?? "",
    phone: normalizedPhone,
    address_line1: (addressData.addressLine1 as string)?.trim() ?? "",
    address_line2: (addressData.addressLine2 as string)?.trim() || null,
    city: (addressData.city as string)?.trim() ?? "",
    state: (addressData.state as string)?.trim() ?? "",
    pincode: (addressData.pincode as string)?.trim() ?? "",
    landmark: (addressData.landmark as string)?.trim() || null,
  };

  // Build order items from cart data
  const groupId = crypto.randomUUID();
  const orderItems: Array<Record<string, unknown>> = [];
  const afterCartTotal =
    Number(pricingData.subtotal ?? 0) -
    Number(pricingData.cartDiscountAmount ?? 0);
  const afterCouponTotal =
    afterCartTotal - Number(pricingData.couponDiscountAmount ?? 0);

  for (const [itemIndex, item] of itemsData.entries()) {
    const normalizedQuantity = Math.max(
      1,
      Math.floor(Number(item.quantity ?? 1)),
    );
    const itemMaterialCost = normalizeNumber(
      Number(item.materialCost ?? 0),
      "material cost",
    );
    const itemMachineCost = normalizeNumber(
      Number(item.machineCost ?? 0),
      "machine cost",
    );
    const postProcessingCharges = normalizeNumber(
      Number(item.postProcessingCharges ?? 0),
      "post processing charges",
    );
    const itemSubtotal = normalizeNumber(
      Number(item.subtotal ?? 0),
      "subtotal",
    );

    const overheadPercent = Number(item.overheadPercentage ?? 0);
    const overheadAmount = normalizeNumber(
      Number(item.overheadAmount ?? 0),
      "overhead amount",
    );

    const marginPercent = Number(item.marginPercentage ?? 0);
    const marginAmount = normalizeNumber(
      Number(item.marginAmount ?? 0),
      "margin amount",
    );

    const totalPrice = normalizeNumber(
      Number(item.totalPrice ?? 0),
      "total price",
    );
    const cartDiscountPercent = Number(pricingData.cartDiscountPercent ?? 0);
    const cartDiscountForItem = normalizeNumber(
      Number(item.cartDiscountAmount ?? 0),
      "quote discount",
    );
    const settlement = item.settlement as
      { coupon: number; offer: number; total: number } | undefined;
    const couponDiscountForItem = settlement
      ? settlement.coupon / 100
      : (couponDiscountShares[itemIndex] ?? 0);
    const offerDiscountForItem = settlement
      ? settlement.offer / 100
      : (offerDiscountShares[itemIndex] ?? 0);
    const itemDelivery = normalizeNumber(
      Number(item.deliveryCharge ?? 0),
      "delivery charge",
    );
    const finalPrice = settlement
      ? roundMoney(settlement.total / 100 - itemDelivery)
      : totalPrice -
        cartDiscountForItem -
        couponDiscountForItem -
        offerDiscountForItem +
        itemDelivery;
    const grandTotal = settlement ? settlement.total / 100 : finalPrice;

    orderItems.push({
      user_id: auth.user.id,
      group_id: groupId,
      quote_version_id: item.quoteVersionId,
      file_url: normalizeOwnedStoragePath(item.fileUrl as string, auth.user.id),
      material: (item.material as string)?.trim() ?? "",
      color: (item.color as string)?.trim() ?? "",
      infill: Math.round(normalizeNumber(Number(item.infill ?? 20), "infill")),
      layer_height: normalizeNumber(
        Number(item.layerHeight ?? 0.2),
        "layer height",
      ),
      post_processing_level: item.postProcessingLevel ?? "none",
      supports: Boolean(item.supports),
      quantity: normalizedQuantity,
      weight: roundMoney(Number(item.finishedPartWeightGrams ?? 0)),
      finished_weight_grams: Number(item.finishedPartWeightGrams ?? 0),
      consumed_material_grams: Number(item.billableMaterialGrams ?? 0),
      solid_volume_mm3: Number(item.modelVolumeMm3 ?? 0),
      normalized_dimensions_mm: item.dimensions ?? {},
      plate_count: Number(item.plateCount ?? 0),
      slicer_time_seconds: Number(item.elapsedSeconds ?? 0),
      quote_profile_versions: item.profileVersions ?? {},
      quote_audit_snapshot: {
        quoteVersionId: item.quoteVersionId,
        pricing: item,
        analysisJobId: item.analysisJobId,
        analysisResultId: item.analysisResultId,
      },
      difficulty_factor: normalizeNumber(
        Number(item.difficultyFactor ?? 1),
        "difficulty factor",
      ),
      material_cost: itemMaterialCost,
      machine_cost: itemMachineCost,
      subtotal: itemSubtotal,
      post_processing_charges: postProcessingCharges,
      overhead_percent: overheadPercent,
      overhead_amount: overheadAmount,
      margin_percent: marginPercent,
      margin_amount: marginAmount,
      ...trimmedAddress,
      delivery_charge: itemDelivery,
      total_price: totalPrice,
      cart_discount_percent: cartDiscountPercent,
      cart_discount: cartDiscountForItem,
      coupon_discount: couponDiscountForItem,
      offer_discount: offerDiscountForItem,
      final_price: finalPrice,
      grand_total: grandTotal,
      price: finalPrice,
      price_per_unit: roundMoney(totalPrice / normalizedQuantity),
      estimated_time: normalizeNumber(
        Number(item.estimatedTime ?? 0),
        "estimated time",
      ),
      status: "confirmed",
      ...(testStudio ? { studio_test: true } : {}),
      discount: roundMoney(
        cartDiscountForItem + couponDiscountForItem + offerDiscountForItem,
      ),
      coupon_code: pricingData.couponCode ?? null,
      coupon_id: pricingData.couponId ?? null,
      offer_id: pricingData.offerId ?? null,
      offer_name: pricingData.offerName ?? null,
      discount_type:
        pricingData.couponDiscountType ?? pricingData.offerDiscountType ?? null,
      notes: `Cart order — ${itemsData.length} item(s). File: ${item.fileName}`,
      payment_status: "paid",
      payment_provider: "razorpay",
      payment_purpose: "custom_quote_full_payment",
      provider_order_id: itemIndex === 0 ? params.razorpayOrderId : null,
      provider_payment_id: itemIndex === 0 ? params.razorpayPaymentId : null,
      payment_amount_paise: itemIndex === 0 ? capture.amountPaise : 0,
      payment_currency: "INR",
      payment_method: razorpayPayment.method ?? null,
      payment_verified_at: new Date().toISOString(),
      status_timestamps: { confirmed: new Date().toISOString() },
    });
  }

  // Only the verified server callback may create paid Studio orders.
  const { data: insertedOrders, error: insertError } = await adminSupabase
    .from("orders")
    .insert(orderItems)
    .select(
      "id, serial_number, order_number, group_id, status, created_at, quote_version_id",
    );

  if (insertError) {
    // A callback and a webhook can both see an empty order set before one wins.
    // Re-read only the matching payment and plate IDs. Never retry the insert.
    if (studioPayment && retry && insertError.code === "23505")
      return finalizeCartPayment(params, auth, webhookAttempt, false);
    if (isMissingSupabaseTableError(insertError, "orders"))
      throw new Error(ORDERS_TABLE_UNAVAILABLE_MESSAGE);
    throw new Error(insertError.message);
  }
  if (!insertedOrders || insertedOrders.length === 0)
    throw new Error("Order submission failed.");

  // Only the insert winner saves the address.
  const savedAddress = {
    full_name: trimmedAddress.full_name,
    phone: trimmedAddress.phone,
    address_line_1: trimmedAddress.address_line1,
    address_line_2: trimmedAddress.address_line2,
    city: trimmedAddress.city,
    state: trimmedAddress.state,
    pincode: trimmedAddress.pincode,
    landmark: trimmedAddress.landmark,
    country: "India",
    is_default: true,
    updated_at: new Date().toISOString(),
  };

  const { data: existingAddr } = await supabase
    .from("addresses")
    .select("id")
    .eq("user_id", auth.user.id)
    .eq("full_name", savedAddress.full_name)
    .eq("phone", savedAddress.phone)
    .eq("address_line_1", savedAddress.address_line_1)
    .eq("city", savedAddress.city)
    .eq("state", savedAddress.state)
    .eq("pincode", savedAddress.pincode)
    .maybeSingle();

  await supabase
    .from("addresses")
    .update({ is_default: false })
    .eq("user_id", auth.user.id);
  if (existingAddr) {
    await supabase
      .from("addresses")
      .update(savedAddress)
      .eq("id", existingAddr.id)
      .eq("user_id", auth.user.id);
  } else {
    await supabase
      .from("addresses")
      .insert({ user_id: auth.user.id, ...savedAddress });
  }

  for (let i = 0; i < insertedOrders.length; i++) {
    const order = insertedOrders[i];
    const cartItem =
      itemsData.find(
        (item) => item.quoteVersionId === order.quote_version_id,
      ) ?? itemsData[i];

    if (order.serial_number == null || !order.created_at)
      throw new Error("Order confirmation incomplete.");

    const orderNumber = formatOrderNumber(
      order.serial_number,
      order.created_at,
    );
    await adminSupabase
      .from("orders")
      .update({
        order_number: orderNumber,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);

    const fileName =
      (cartItem?.fileName as string) ?? `item-${order.id.slice(0, 8)}.stl`;
    await adminSupabase.from("model_files").upsert(
      {
        user_id: auth.user.id,
        file_name: fileName,
        file_url: cartItem?.fileUrl as string,
        material: (cartItem?.material as string)?.trim() ?? "",
        status: "ordered",
        uploaded_at: new Date().toISOString(),
      },
      { onConflict: "user_id,file_url", ignoreDuplicates: false },
    );

    const quoteVersionId = String(cartItem?.quoteVersionId ?? "");
    const { data: acceptedQuote, error: acceptedQuoteError } =
      await adminSupabase
        .from("quote_versions")
        .update({
          order_id: order.id,
          status: "accepted",
          updated_at: new Date().toISOString(),
        })
        .eq("id", quoteVersionId)
        .eq("user_id", auth.user.id)
        .eq("status", "approved")
        .select("id")
        .single();
    if (acceptedQuoteError || !acceptedQuote) {
      // A concurrent verifier may already have bound this exact quote.
      const { data: bound } = await adminSupabase
        .from("quote_versions")
        .select("id")
        .eq("id", quoteVersionId)
        .eq("user_id", auth.user.id)
        .eq("order_id", order.id)
        .eq("status", "accepted")
        .maybeSingle();
      if (!bound)
        throw new Error(
          acceptedQuoteError?.message ??
            "Could not accept the paid quote version.",
        );
    }
    await logQuoteEvent({
      quoteVersionId,
      orderId: order.id,
      actorId: auth.user.id,
      actorRole: webhookAttempt ? "system" : "customer",
      eventType: "submitted",
      previousStatus: "approved",
      newStatus: "accepted",
      note: `Paid cart order — item ${i + 1} of ${insertedOrders.length}`,
    });
  }

  // Track coupon/offer redemptions
  const couponId = pricingData.couponId as string | null;
  const couponDiscountType = pricingData.couponDiscountType as string | null;
  const couponDiscountAmount = Number(pricingData.couponDiscountAmount ?? 0);
  const offerId = pricingData.offerId as string | null;
  const offerDiscountType = pricingData.offerDiscountType as string | null;
  const offerDiscountAmount = Number(pricingData.offerDiscountAmount ?? 0);
  const firstOrder =
    insertedOrders.find(
      (order) => order.quote_version_id === quoteVersionIds[0],
    ) ?? insertedOrders[0];
  const firstOrderNumber = formatOrderNumber(
    firstOrder.serial_number,
    firstOrder.created_at,
  );

  // A test transaction must not consume offers, send fulfilment messages or record sales events.
  if (testStudio) {
    await markQuoteCapturePaid({
      reference: capture.reference,
      razorpayOrderId: params.razorpayOrderId,
      paymentAttemptId: capture.paymentAttemptId ?? "",
      orderId: firstOrder.id,
    });
    await convertPaidCart(firstOrder.id);
    revalidatePath("/my-orders");
    revalidatePath("/cart");
    return {
      orderId: firstOrder.id,
      orderNumber: "TEST-" + firstOrderNumber,
      itemCount: insertedOrders.length,
    };
  }

  // Re-validate coupon usage_per_user before recording redemption
  if (couponId) {
    const { data: couponRecord } = await adminSupabase
      .from("coupons")
      .select("usage_per_user")
      .eq("id", couponId)
      .maybeSingle();
    if (couponRecord?.usage_per_user != null) {
      const { count: couponUsage } = await supabase
        .from("redemptions")
        .select("id", { count: "exact", head: true })
        .eq("coupon_id", couponId)
        .eq("user_id", auth.user.id);
      if ((couponUsage ?? 0) >= Number(couponRecord.usage_per_user)) {
        throw new Error(
          "You have already used this coupon the maximum number of times.",
        );
      }
    }
  }

  // Re-validate offer usage_per_user before recording redemption
  if (offerId) {
    const { data: offerRecord } = await adminSupabase
      .from("offers")
      .select("usage_per_user")
      .eq("id", offerId)
      .maybeSingle();
    if (offerRecord?.usage_per_user != null) {
      const { count: offerUsage } = await supabase
        .from("redemptions")
        .select("id", { count: "exact", head: true })
        .eq("offer_id", offerId)
        .eq("user_id", auth.user.id);
      if ((offerUsage ?? 0) >= Number(offerRecord.usage_per_user)) {
        throw new Error(
          "You have already used this offer the maximum number of times.",
        );
      }
    }
  }

  if (couponId) {
    await adminSupabase.from("redemptions").insert({
      user_id: auth.user.id,
      order_id: firstOrderNumber,
      coupon_id: couponId,
      discount_type: couponDiscountType ?? "percentage",
      discount_value: couponDiscountAmount,
      discount_applied: couponDiscountAmount,
      order_amount: afterCartTotal,
    });
    await adminSupabase.rpc("increment_coupon_used_count", {
      coupon_id: couponId,
    });
  }

  if (offerId) {
    await adminSupabase.from("redemptions").insert({
      user_id: auth.user.id,
      order_id: firstOrderNumber,
      offer_id: offerId,
      discount_type: offerDiscountType ?? "percentage",
      discount_value: offerDiscountAmount,
      discount_applied: offerDiscountAmount,
      order_amount: afterCouponTotal,
    });
    await adminSupabase.rpc("increment_offer_used_count", {
      offer_id: offerId,
    });
  }

  const { data: attemptRow } = await adminSupabase
    .from("payment_attempts")
    .select("id")
    .eq("provider_order_id", params.razorpayOrderId)
    .maybeSingle();
  const paymentAttemptId = attemptRow?.id ?? capture.paymentAttemptId ?? "";

  await markQuoteCapturePaid({
    reference: capture.reference,
    razorpayOrderId: params.razorpayOrderId,
    paymentAttemptId,
    orderId: firstOrder.id,
  });

  await convertPaidCart(firstOrder.id);

  // Send payment confirmation email immediately
  const paymentEmail = notifyPaymentCaptured({
    receiptOnly: true,
    id: paymentAttemptId,
    customer_id: auth.user.id,
    internal_order_type: "custom_quote",
    internal_order_id: capture.reference,
    amount_paise: capture.amountPaise,
    payment_method: razorpayPayment.method ?? null,
    provider_payment_id: params.razorpayPaymentId,
  }).catch((error) =>
    reportError(error, "Payment captured notification failed", {
      module: "email",
      level: "warn",
      tags: { flow: "cart_payment", orderId: firstOrder.id },
    }),
  );

  const orderItemsEmail = itemsData.map((item: Record<string, unknown>) => ({
    name: String(item.fileName ?? ""),
    material: String(item.material ?? ""),
    color: String(item.color ?? ""),
    quantity: Math.max(1, Math.floor(Number(item.quantity ?? 1))),
    price: Number(
      item.totalPrice ?? item.finalPrice ?? item.price ?? 0,
    ).toFixed(2),
  }));
  const orderUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/my-orders/${firstOrder.id}`;
  const adminOrderUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/admin/orders/${firstOrder.id}`;
  const buyerEmail = sendOrderPlacedCustomer(
    auth.user.id,
    auth.profile.email,
    firstOrderNumber,
    auth.profile.name,
    String(capture.amountPaise / 100),
    orderItemsEmail,
    orderUrl,
  ).catch((error) =>
    reportError(error, "Cart payment customer email failed", {
      module: "email",
      level: "warn",
      tags: { flow: "cart_payment", orderId: firstOrder.id },
    }),
  );
  const adminEmail = sendOrderPlacedAdmin(
    "",
    firstOrderNumber,
    auth.profile.email,
    auth.profile.name,
    String(capture.amountPaise / 100),
    adminOrderUrl,
  ).catch((error) =>
    reportError(error, "Cart payment admin email failed", {
      module: "email",
      level: "warn",
      tags: { flow: "cart_payment", orderId: firstOrder.id },
    }),
  );

  // WhatsApp order-confirmation template (fires on paid; deduped per order).
  // Group payments cover multiple orders — the confirmation carries the group
  // total against the lead order number.
  const whatsapp = notifyWhatsAppOrderConfirmed({
    orderId: firstOrder.id,
    orderNumber: firstOrderNumber,
    amountPaise: capture.amountPaise,
    orderTable: "orders",
    userId: auth.user.id,
  }).catch((error) =>
    reportError(error, "Cart WhatsApp confirmation failed", {
      module: "whatsapp",
      level: "warn",
      tags: { flow: "cart_payment", orderId: firstOrder.id },
    }),
  );

  await Promise.allSettled([paymentEmail, buyerEmail, adminEmail, whatsapp]);
  void trackFeatureUsage(auth.user.id, "order_placed", {
    source: "cart",
    groupId,
    orderId: firstOrder.id,
    itemCount: insertedOrders.length,
    unitCount: itemsData.reduce(
      (sum, item) => sum + Math.max(1, Math.floor(Number(item.quantity ?? 1))),
      0,
    ),
    couponCode: pricingData.couponCode as string | null,
    offerId,
    grandTotal: capture.amountPaise / 100,
  }).catch((error) =>
    reportError(error, "Cart payment feature tracking failed", {
      module: "tracking",
      level: "warn",
      tags: { flow: "cart_payment", orderId: firstOrder.id },
    }),
  );

  const { data: profilePhone } = await adminSupabase
    .from("profiles")
    .select("phone_number")
    .eq("id", auth.user.id)
    .maybeSingle();

  // Fetch the payment attempt metadata to retrieve fbp/fbc for CAPI match quality
  const { data: attemptMetaRow } = await adminSupabase
    .from("payment_attempts")
    .select("metadata")
    .eq("id", paymentAttemptId)
    .maybeSingle();
  const attemptMeta = (attemptMetaRow?.metadata ?? {}) as Record<
    string,
    unknown
  >;

  // Custom-quote cart orders have no catalog SKUs — never send order UUIDs as
  // content_ids (they create "unmatched event" noise in Meta Events Manager).
  const contentIds: string[] = [];
  const contents: Array<{ id: string; quantity: number; item_price?: number }> =
    [];
  const purchaseEvent = buildPurchaseEvent({
    eventId: generateEventId(),
    eventSourceUrl: `${process.env.NEXT_PUBLIC_SITE_URL || "https://flux3d.in"}/my-orders/${firstOrder.id}`,
    customerEmail: auth.profile.email,
    customerPhone: profilePhone?.phone_number,
    customerId: auth.user.id,
    contentIds,
    contents,
    value: capture.amountPaise / 100,
    currency: "INR",
    orderId: firstOrderNumber,
    numItems: insertedOrders.length,
  });
  // Attach browser pixel cookies stored at payment initiation for match quality
  if (typeof attemptMeta.meta_fbp === "string")
    purchaseEvent.user_data.fbp = attemptMeta.meta_fbp;
  if (typeof attemptMeta.meta_fbc === "string")
    purchaseEvent.user_data.fbc = attemptMeta.meta_fbc;

  await sendCapiEvents([purchaseEvent], undefined).catch((err) =>
    console.error("[Meta CAPI] Purchase event failed:", err),
  );

  revalidatePath("/my-orders");
  revalidatePath("/cart");

  return {
    orderId: firstOrder.id,
    orderNumber: firstOrderNumber,
    itemCount: insertedOrders.length,
  };
}
