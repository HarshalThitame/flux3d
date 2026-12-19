"use server";

import { finalizeCartPayment } from "@/lib/quote/finalize-cart";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth/server";
import {
  formatOrderNumber,
  normalizePhone,
  validateAddressFields,
} from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import {
  isMissingSupabaseTableError,
  ORDERS_TABLE_UNAVAILABLE_MESSAGE,
} from "@/lib/quote/supabase-errors";
import { normalizeOwnedStoragePath } from "@/lib/quote/storage-path";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  calculatePricingWaterfall,
  getHighestCartDiscountTier,
  roundMoney,
  type PromotionInput,
} from "@/lib/quote/pricing-waterfall";
import { trackFeatureUsage } from "@/lib/tracking/featureTracker";
import { logQuoteEvent } from "@/lib/quote/audit";
import { redactSensitiveValues } from "@/lib/security/redact";
import { verifyModelVolume } from "@/lib/storage/verify-metadata";
import {
  sendOrderPlacedCustomer,
  sendOrderPlacedAdmin,
} from "@/lib/email/triggers";
import { reportError } from "@/lib/error-handling";
import { createQuoteCapture } from "@/lib/quote/capture";
import {
  createRazorpayOrder,
  getRazorpayConfig,
  makeReceipt,
  verifyRazorpayCheckoutSignature,
  getPublicRazorpayKeyId,
} from "@/lib/payments/razorpay";
import {
  upsertPaymentAttempt,
  insertPaymentAuditLog,
} from "@/lib/payments/repository";
import { updatePaymentAttemptStatus } from "@/lib/payments/state";
import {
  prepareAuthoritativeCartPayment,
  previewCartAmounts,
  type PrepareAuthoritativeCartPaymentInput,
} from "@/lib/quote/checkout";
import { rateLimitCheck } from "@/lib/rate-limit";
import { normalizeNumber, allocateAmount } from "@/lib/quote/cart-amounts";

type CartOrderItem = {
  quoteId: string;
  fileUrl: string;
  fileName: string;
  material: string;
  color: string;
  quantity?: number;
  infill: number;
  layerHeight: number;
  postProcessingLevel: "none" | "sanded" | "sanded-painted";
  supports: boolean;
  postProcessingCharges?: number;
  materialCost?: number;
  machineCost?: number;
  subtotal?: number;
  overheadPercentage?: number;
  overheadAmount?: number;
  marginPercentage?: number;
  marginAmount?: number;
  totalPrice?: number;
  cartDiscountAmount?: number;
  cartDiscountPercent?: number;
  finalPrice?: number;
  deliveryCharge?: number;
  grandTotal?: number;
  price: number;
  estimatedTime: number;
  weight: number;
  modelVolumeMm3?: number;
  difficultyFactor?: number;
  dimensions: {
    x: number;
    y: number;
    z: number;
  };
};

type CreateCartOrderInput = {
  items: CartOrderItem[];
  subtotal: number;
  itemsTotal?: number;
  cartDiscountAmount?: number;
  cartDiscountPercent?: number;
  couponDiscountAmount?: number;
  couponCode?: string | null;
  couponId?: string | null;
  couponDiscountType?: string | null;
  offerId?: string | null;
  offerDiscountAmount?: number;
  offerName?: string | null;
  offerCode?: string | null;
  offerDiscountType?: string | null;
  finalPrice?: number;
  deliveryCharge?: number;
  grandTotal?: number;
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  landmark: string;
  discount?: number;
  /** Meta pixel _fbp cookie — stored for server-side CAPI Purchase event match quality */
  fbp?: string;
  /** Meta pixel _fbc cookie — stored for server-side CAPI Purchase event match quality */
  fbc?: string;
};

type PreparedCartOrderItem = CartOrderItem & {
  normalizedQuantity: number;
  materialCost: number;
  machineCost: number;
  subtotal: number;
  postProcessingCharges: number;
  overheadPercent: number;
  overheadAmount: number;
  marginPercent: number;
  marginAmount: number;
  totalPrice: number;
};

// Historical pre-payment path retained only for reading old capture shapes.
// It is intentionally not exported and therefore cannot be invoked as a Server Action.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function legacyCreateCartOrderAction(
  input: CreateCartOrderInput,
): Promise<{
  orderId: string;
  orderNumber: string;
  itemCount: number;
}> {
  const auth = await requireUser("/cart/delivery");
  const supabase = await createServerSupabaseClient();
  const adminSupabase = createAdminSupabaseClient();

  if (input.items.length === 0) {
    throw new Error("Your cart is empty. Add items before ordering.");
  }

  const addressErrors = validateAddressFields({
    fullName: input.fullName,
    phone: input.phone,
    addressLine1: input.addressLine1,
    addressLine2: input.addressLine2,
    city: input.city,
    state: input.state,
    pincode: input.pincode,
    landmark: input.landmark,
  });

  for (const item of input.items) {
    if (!item.fileUrl.trim()) {
      throw new Error(`Item "${item.fileName}" is missing a file upload.`);
    }
    if (!item.material.trim() || !item.color.trim()) {
      throw new Error(
        `Item "${item.fileName}" is missing material or color selection.`,
      );
    }
  }

  if (Object.keys(addressErrors).length > 0) {
    throw new Error("Complete the delivery address before placing the order.");
  }

  const normalizedPhone = normalizePhone(input.phone);
  const trimmedAddress = {
    full_name: input.fullName.trim(),
    phone: normalizedPhone,
    address_line1: input.addressLine1.trim(),
    address_line2: input.addressLine2?.trim()
      ? input.addressLine2.trim()
      : null,
    city: input.city.trim(),
    state: input.state.trim(),
    pincode: input.pincode.trim(),
    landmark: input.landmark?.trim() ? input.landmark.trim() : null,
  };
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

  const { data: existingAddress } = await supabase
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

  const { error: clearDefaultAddressError } = await supabase
    .from("addresses")
    .update({ is_default: false })
    .eq("user_id", auth.user.id);

  if (clearDefaultAddressError) {
    console.error(
      "[orders] Failed to clear default delivery addresses:",
      clearDefaultAddressError,
    );
  }

  if (existingAddress) {
    const { error: addressUpdateError } = await supabase
      .from("addresses")
      .update(savedAddress)
      .eq("id", existingAddress.id)
      .eq("user_id", auth.user.id);

    if (addressUpdateError) {
      console.error(
        "[orders] Failed to update delivery address:",
        addressUpdateError,
      );
    }
  } else {
    const { error: addressInsertError } = await supabase
      .from("addresses")
      .insert({
        user_id: auth.user.id,
        ...savedAddress,
      });

    if (addressInsertError) {
      console.error(
        "[orders] Failed to insert delivery address:",
        addressInsertError,
      );
    }
  }

  const groupId = crypto.randomUUID();
  const settings = await getSettings();
  const preparedItems: PreparedCartOrderItem[] = [];

  for (const item of input.items) {
    const normalizedQuantity = Math.max(
      1,
      Math.floor(Number(item.quantity ?? 1)),
    );

    if (item.modelVolumeMm3 && item.modelVolumeMm3 > 0 && item.fileUrl) {
      const safeFileUrl = normalizeOwnedStoragePath(item.fileUrl, auth.user.id);
      const volumeCheck = await verifyModelVolume(
        safeFileUrl,
        item.modelVolumeMm3,
      );
      if (!volumeCheck.valid) {
        throw new Error(
          volumeCheck.error ??
            `Volume verification failed for "${item.fileName}".`,
        );
      }
    }

    // Price locked at quote time — do not recalculate from raw inputs
    const itemMaterialCost = normalizeNumber(
      item.materialCost ?? 0,
      "material cost",
    );
    const itemMachineCost = normalizeNumber(
      item.machineCost ?? 0,
      "machine cost",
    );
    const postProcessingCharges = normalizeNumber(
      item.postProcessingCharges ?? 0,
      "post processing charges",
    );
    const providedOverheadPercent = Number(item.overheadPercentage ?? 0);
    const overheadPercent = normalizeNumber(
      providedOverheadPercent > 0
        ? providedOverheadPercent
        : settings.overheadPercentage,
      "overhead percent",
    );
    const providedMarginPercent = Number(item.marginPercentage ?? 0);
    const marginPercent = normalizeNumber(
      providedMarginPercent > 0
        ? providedMarginPercent
        : settings.marginPercentage,
      "margin percent",
    );
    const itemWaterfall = calculatePricingWaterfall({
      materialCost: itemMaterialCost,
      machineCost: itemMachineCost,
      postProcessingCharges,
      quantity: normalizedQuantity,
      overheadPercent,
      marginPercent,
      deliveryCharge: 0,
      deliveryThreshold: settings.deliveryChargeThreshold,
      defaultDeliveryCharge: settings.defaultDeliveryCharge,
    });

    preparedItems.push({
      ...item,
      normalizedQuantity,
      materialCost: itemMaterialCost,
      machineCost: itemMachineCost,
      subtotal: itemWaterfall.subtotal,
      postProcessingCharges,
      overheadPercent,
      overheadAmount: itemWaterfall.overheadAmount,
      marginPercent,
      marginAmount: itemWaterfall.marginAmount,
      totalPrice: itemWaterfall.priceBeforeDiscount,
    });
  }
  const basePrices = preparedItems.map((item) => item.totalPrice);
  const totalPriceTotal = roundMoney(
    basePrices.reduce((sum, price) => sum + price, 0),
  );
  const cartTier = getHighestCartDiscountTier(
    totalPriceTotal,
    settings.cartDiscountTiers,
    settings.cartDiscountEnabled,
  );
  const cartDiscountPercent = normalizeNumber(
    cartTier?.discountPercent ?? 0,
    "cart discount percent",
  );
  const cartWaterfall = calculatePricingWaterfall({
    materialCost: totalPriceTotal,
    machineCost: 0,
    postProcessingCharges: 0,
    quantity: preparedItems.reduce(
      (sum, item) => sum + item.normalizedQuantity,
      0,
    ),
    overheadPercent: 0,
    marginPercent: 0,
    cartDiscountPercent,
    deliveryCharge: 0,
    deliveryThreshold: settings.deliveryChargeThreshold,
    defaultDeliveryCharge: settings.defaultDeliveryCharge,
  });
  const cartDiscountAmount = cartWaterfall.cartDiscountAmount;
  const afterCartTotal = cartWaterfall.afterCart;

  let couponPromotion: PromotionInput | null = null;
  let couponDiscountType = input.couponDiscountType ?? null;
  let couponId = input.couponId ?? null;
  let couponCode = input.couponCode ?? null;
  let couponFreeShipping = false;

  if (couponId || couponCode) {
    let couponQuery = adminSupabase
      .from("coupons")
      .select(
        "id, code, discount_type, discount_value, max_discount, min_order_value, starts_at, expires_at, is_active, usage_limit, usage_per_user, used_count, first_order_only",
      );

    couponQuery = couponId
      ? couponQuery.eq("id", couponId)
      : couponQuery.eq("code", couponCode);
    const { data: coupon, error: couponError } =
      await couponQuery.maybeSingle();

    if (couponError) throw new Error(couponError.message);
    if (!coupon)
      throw new Error("Coupon no longer exists. Remove it and try again.");

    const now = new Date();
    const startsAt = new Date(String(coupon.starts_at));
    const expiresAt = new Date(String(coupon.expires_at));
    if (!coupon.is_active) throw new Error("This coupon is no longer active.");
    if (Number.isFinite(startsAt.getTime()) && now < startsAt)
      throw new Error("This coupon is not active yet.");
    if (Number.isFinite(expiresAt.getTime()) && now > expiresAt)
      throw new Error("This coupon has expired.");
    if (
      coupon.usage_limit != null &&
      Number(coupon.used_count ?? 0) >= Number(coupon.usage_limit)
    ) {
      throw new Error("This coupon has reached its usage limit.");
    }
    if (afterCartTotal < Number(coupon.min_order_value ?? 0)) {
      throw new Error(
        `Minimum order value of ₹${Number(coupon.min_order_value ?? 0).toLocaleString("en-IN")} required for this coupon.`,
      );
    }
    if (coupon.usage_per_user != null) {
      const { count, error: usageError } = await supabase
        .from("redemptions")
        .select("id", { count: "exact", head: true })
        .eq("coupon_id", coupon.id)
        .eq("user_id", auth.user.id);

      if (usageError) throw new Error(usageError.message);
      if ((count ?? 0) >= Number(coupon.usage_per_user)) {
        throw new Error(
          "You have already used this coupon the maximum number of times.",
        );
      }
    }
    if (coupon.first_order_only) {
      const { count, error: firstOrderError } = await supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("user_id", auth.user.id);

      if (firstOrderError) throw new Error(firstOrderError.message);
      if ((count ?? 0) > 0)
        throw new Error("This coupon is for first-time orders only.");
    }

    couponId = coupon.id as string;
    couponCode = coupon.code as string;
    couponDiscountType = String(coupon.discount_type);
    couponFreeShipping = couponDiscountType === "free_shipping";
    couponPromotion = couponFreeShipping
      ? null
      : {
          discountType: couponDiscountType,
          discountValue: Number(coupon.discount_value ?? 0),
          maxDiscount:
            coupon.max_discount == null ? null : Number(coupon.max_discount),
        };
  }

  let offerDiscountType = input.offerDiscountType ?? null;
  let offerName = input.offerName ?? null;
  let offerId = input.offerId ?? null;
  let offerPromotion: PromotionInput | null = null;
  let offerFreeShipping = false;

  if (offerId) {
    const { data: offer, error: offerError } = await adminSupabase
      .from("offers")
      .select(
        "id, title, badge_text, sale_label, offer_type, discount_value, max_discount, starts_at, ends_at, is_active, usage_limit, usage_per_user, used_count",
      )
      .eq("id", offerId)
      .maybeSingle();

    if (offerError) throw new Error(offerError.message);

    const now = new Date();
    const startsAt = offer ? new Date(String(offer.starts_at)) : null;
    const endsAt = offer ? new Date(String(offer.ends_at)) : null;

    if (offer && offer.usage_per_user != null) {
      const { count: offerUsage, error: offerUsageErr } = await supabase
        .from("redemptions")
        .select("id", { count: "exact", head: true })
        .eq("offer_id", offer.id)
        .eq("user_id", auth.user.id);
      if (offerUsageErr) throw new Error(offerUsageErr.message);
      if ((offerUsage ?? 0) >= Number(offer.usage_per_user)) {
        throw new Error(
          "You have already used this offer the maximum number of times.",
        );
      }
    }

    const isOfferValid = Boolean(
      offer &&
      offer.is_active &&
      (!startsAt || !Number.isFinite(startsAt.getTime()) || now >= startsAt) &&
      (!endsAt || !Number.isFinite(endsAt.getTime()) || now <= endsAt) &&
      (offer.usage_limit == null ||
        Number(offer.used_count ?? 0) < Number(offer.usage_limit)),
    );

    if (isOfferValid && offer) {
      offerId = offer.id as string;
      offerDiscountType =
        offer.offer_type === "buy_x_get_y"
          ? "percentage"
          : String(offer.offer_type);
      offerName = String(
        offer.title ??
          offer.badge_text ??
          offer.sale_label ??
          input.offerCode ??
          "Offer",
      );
      offerFreeShipping = offerDiscountType === "free_shipping";
      offerPromotion = offerFreeShipping
        ? null
        : {
            discountType: offerDiscountType,
            discountValue: Number(offer.discount_value ?? 0),
            maxDiscount:
              offer.max_discount == null ? null : Number(offer.max_discount),
          };
    } else {
      offerId = null;
      offerDiscountType = null;
      offerName = null;
    }
  }

  const groupWaterfall = calculatePricingWaterfall({
    materialCost: totalPriceTotal,
    machineCost: 0,
    postProcessingCharges: 0,
    quantity: preparedItems.reduce(
      (sum, item) => sum + item.normalizedQuantity,
      0,
    ),
    overheadPercent: 0,
    marginPercent: 0,
    cartDiscountPercent,
    coupon: couponPromotion,
    offer: offerPromotion,
    deliveryCharge: couponFreeShipping || offerFreeShipping ? 0 : null,
    deliveryThreshold: settings.deliveryChargeThreshold,
    defaultDeliveryCharge: settings.defaultDeliveryCharge,
  });
  const couponDiscountAmount = groupWaterfall.couponDiscountAmount;
  const offerDiscountAmount = groupWaterfall.offerDiscountAmount;
  const resolvedDeliveryChargeTotal = groupWaterfall.deliveryCharge;
  const afterCouponTotal = groupWaterfall.afterCoupon;
  const cartDiscountShares = allocateAmount(cartDiscountAmount, basePrices);
  const couponDiscountShares = allocateAmount(couponDiscountAmount, basePrices);
  const offerDiscountShares = allocateAmount(offerDiscountAmount, basePrices);
  const afterAllDiscounts = basePrices.map((base, index) =>
    roundMoney(
      base -
        cartDiscountShares[index] -
        couponDiscountShares[index] -
        offerDiscountShares[index],
    ),
  );
  const deliveryShares = allocateAmount(
    resolvedDeliveryChargeTotal,
    afterAllDiscounts,
  );

  const orderItems = preparedItems.map((item, index) => {
    const normalizedQuantity = item.normalizedQuantity;
    const itemMaterialCost = item.materialCost;
    const itemMachineCost = item.machineCost;
    const itemSubtotal = item.subtotal;
    const postProcessingCharges = item.postProcessingCharges;
    const totalPrice = normalizeNumber(basePrices[index], "total price");
    const overheadPercent = item.overheadPercent;
    const overheadAmount = item.overheadAmount;
    const marginPercent = item.marginPercent;
    const marginAmount = item.marginAmount;
    const cartDiscountForItem = cartDiscountShares[index] ?? 0;
    const couponDiscountForItem = couponDiscountShares[index] ?? 0;
    const offerDiscountForItem = offerDiscountShares[index] ?? 0;
    const finalPrice = Math.max(0, afterAllDiscounts[index] ?? 0);
    const itemDelivery = deliveryShares[index] ?? 0;
    const grandTotal = Math.max(0, finalPrice + itemDelivery);
    return {
      user_id: auth.user.id,
      group_id: groupId,
      file_url: normalizeOwnedStoragePath(item.fileUrl, auth.user.id),
      material: item.material.trim(),
      color: item.color.trim(),
      infill: Math.round(normalizeNumber(item.infill, "infill")),
      layer_height: normalizeNumber(item.layerHeight, "layer height"),
      post_processing_level: item.postProcessingLevel,
      supports: item.supports,
      quantity: normalizedQuantity,
      weight: roundMoney(item.weight ?? 0),
      difficulty_factor: normalizeNumber(
        item.difficultyFactor ?? 1,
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
      estimated_time: normalizeNumber(item.estimatedTime, "estimated time"),
      status: "pending",
      discount: roundMoney(
        cartDiscountForItem + couponDiscountForItem + offerDiscountForItem,
      ),
      coupon_code: couponCode,
      coupon_id: couponId,
      offer_id: offerId,
      offer_name: offerName,
      discount_type: couponDiscountType ?? offerDiscountType ?? null,
      notes: `Cart order - ${input.items.length} item(s), ${normalizedQuantity} pcs. File: ${item.fileName}`,
    };
  });

  const { data: insertedOrders, error: insertError } = await supabase
    .from("orders")
    .insert(orderItems)
    .select("id, serial_number, order_number, group_id, status, created_at");

  if (insertError) {
    if (isMissingSupabaseTableError(insertError, "orders")) {
      throw new Error(ORDERS_TABLE_UNAVAILABLE_MESSAGE);
    }

    throw new Error(insertError.message);
  }

  if (!insertedOrders || insertedOrders.length === 0) {
    throw new Error(
      "Order submission did not return a confirmation. Please try again.",
    );
  }

  for (let i = 0; i < insertedOrders.length; i++) {
    const order = insertedOrders[i];
    const cartItem = input.items[i];

    if (order.serial_number == null || !order.created_at) {
      throw new Error(
        "Order submission returned incomplete confirmation details. Please try again.",
      );
    }

    const orderNumber = formatOrderNumber(
      order.serial_number,
      order.created_at,
    );
    const { error: updateError } = await adminSupabase
      .from("orders")
      .update({
        order_number: orderNumber,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);

    if (updateError) {
      throw new Error(updateError.message);
    }

    const fileName = cartItem?.fileName ?? `item-${order.id.slice(0, 8)}.stl`;

    const { error: modelFileError } = await adminSupabase
      .from("model_files")
      .upsert(
        {
          user_id: auth.user.id,
          file_name: fileName,
          file_url: cartItem?.fileUrl ?? "",
          material: cartItem?.material?.trim() ?? "",
          status: "ordered",
          uploaded_at: new Date().toISOString(),
        },
        { onConflict: "user_id,file_url", ignoreDuplicates: false },
      );

    if (modelFileError) {
      console.error(
        "[cart-orders] Failed to track model file:",
        modelFileError,
      );
    }

    const { data: quoteVersionRow, error: quoteVersionError } =
      await adminSupabase
        .from("quote_versions")
        .insert({
          quote_id: `F3D-${orderNumber}`,
          order_id: order.id,
          user_id: auth.user.id,
          version_number: 1,
          status: "approved",
          snapshot_schema_version: 1,
          approved_at: new Date().toISOString(),
          approved_by: auth.user.id,
          pricing_snapshot: redactSensitiveValues({
            totalPrice: cartItem?.totalPrice ?? 0,
            finalPrice: cartItem?.finalPrice ?? 0,
            grandTotal: cartItem?.grandTotal ?? 0,
            materialCost: cartItem?.materialCost ?? 0,
            machineCost: cartItem?.machineCost ?? 0,
            postProcessingCharges: cartItem?.postProcessingCharges ?? 0,
          }),
          material_id: cartItem?.material?.trim() ?? "",
          config: {},
          model_metadata: redactSensitiveValues({
            fileName: cartItem?.fileName ?? "",
            fileSize: 0,
            extension: cartItem?.fileName?.split(".").pop() ?? "",
            dimensions: cartItem?.dimensions ?? { x: 0, y: 0, z: 0 },
          }),
        })
        .select("id")
        .maybeSingle();

    if (quoteVersionError) {
      console.error(
        "[cart-orders] Failed to create quote version:",
        quoteVersionError,
      );
    } else if (quoteVersionRow?.id) {
      await logQuoteEvent({
        quoteVersionId: quoteVersionRow.id,
        orderId: order.id,
        actorId: auth.user.id,
        actorRole: "customer",
        eventType: "created",
        previousStatus: null,
        newStatus: "approved",
        note: `Cart order — item ${i + 1} of ${input.items.length}`,
      });
    }
  }

  if (couponId) {
    const firstOrder = insertedOrders[0];
    const orderNumber = formatOrderNumber(
      firstOrder.serial_number,
      firstOrder.created_at,
    );

    const { error: redemptionError } = await adminSupabase
      .from("redemptions")
      .insert({
        user_id: auth.user.id,
        order_id: orderNumber,
        coupon_id: couponId,
        discount_type: couponDiscountType ?? "percentage",
        discount_value: couponDiscountAmount,
        discount_applied: couponDiscountAmount,
        order_amount: afterCartTotal,
      });

    if (redemptionError) {
      throw new Error(redemptionError.message);
    }

    const { error: incrementError } = await adminSupabase.rpc(
      "increment_coupon_used_count",
      { coupon_id: couponId },
    );
    if (incrementError) throw new Error(incrementError.message);
  }

  if (offerId) {
    const firstOrder = insertedOrders[0];
    const orderNumber = formatOrderNumber(
      firstOrder.serial_number,
      firstOrder.created_at,
    );

    const { error: redemptionError } = await adminSupabase
      .from("redemptions")
      .insert({
        user_id: auth.user.id,
        order_id: orderNumber,
        offer_id: offerId,
        discount_type: offerDiscountType ?? "percentage",
        discount_value: offerDiscountAmount,
        discount_applied: offerDiscountAmount,
        order_amount: afterCouponTotal,
      });

    if (redemptionError) {
      throw new Error(redemptionError.message);
    }

    const { error: incrementError } = await adminSupabase.rpc(
      "increment_offer_used_count",
      { offer_id: offerId },
    );
    if (incrementError) throw new Error(incrementError.message);
  }

  void trackFeatureUsage(auth.user.id, "order_placed", {
    source: "cart",
    groupId,
    orderId: insertedOrders[0].id,
    itemCount: input.items.length,
    unitCount: input.items.reduce(
      (sum, item) => sum + Math.max(1, Math.floor(item.quantity ?? 1)),
      0,
    ),
    couponCode,
    offerId,
    grandTotal: groupWaterfall.grandTotal,
  }).catch((error) =>
    reportError(error, "Cart order feature tracking failed", {
      module: "tracking",
      level: "warn",
      tags: { flow: "cart_order", orderId: insertedOrders[0].id },
    }),
  );

  const orderItemsEmail = input.items.map((item) => ({
    name: item.fileName,
    material: item.material,
    color: item.color,
    quantity: Math.max(1, Math.floor(item.quantity ?? 1)),
    price: String(item.grandTotal ?? item.finalPrice ?? item.price ?? 0),
  }));
  const orderUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/my-orders/${insertedOrders[0].id}`;
  const adminOrderUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/admin/orders/${insertedOrders[0].id}`;
  sendOrderPlacedCustomer(
    auth.user.id,
    auth.profile.email,
    formatOrderNumber(
      insertedOrders[0].serial_number,
      insertedOrders[0].created_at,
    ),
    auth.profile.name,
    String(groupWaterfall.grandTotal ?? 0),
    orderItemsEmail,
    orderUrl,
  ).catch((error) =>
    reportError(error, "Cart order customer email failed", {
      module: "email",
      level: "warn",
      tags: { flow: "cart_order", orderId: insertedOrders[0].id },
    }),
  );
  sendOrderPlacedAdmin(
    "",
    formatOrderNumber(
      insertedOrders[0].serial_number,
      insertedOrders[0].created_at,
    ),
    auth.profile.email,
    auth.profile.name,
    String(groupWaterfall.grandTotal ?? 0),
    adminOrderUrl,
  ).catch((error) =>
    reportError(error, "Cart order admin email failed", {
      module: "email",
      level: "warn",
      tags: { flow: "cart_order", orderId: insertedOrders[0].id },
    }),
  );

  revalidatePath("/my-orders");
  revalidatePath("/cart");

  return {
    orderId: insertedOrders[0].id,
    orderNumber: formatOrderNumber(
      insertedOrders[0].serial_number,
      insertedOrders[0].created_at,
    ),
    itemCount: input.items.reduce(
      (sum, item) => sum + Math.max(1, Math.floor(item.quantity ?? 1)),
      0,
    ),
  };
}

export type PrepareCartPaymentResult = {
  reference: string;
  session: {
    keyId: string;
    orderId: string;
    amount: number;
    currency: string;
  };
  customer: {
    name: string;
    email: string;
    contact: string;
  };
};

export async function previewStudioCart(
  input: PrepareAuthoritativeCartPaymentInput,
) {
  const auth = await requireUser("/cart/delivery");
  if (!(await rateLimitCheck("studio-cart:" + auth.user.id, 60, 30)).success)
    return { error: "Please wait a minute before retrying." };
  try {
    return {
      summary: await previewCartAmounts(
        { userId: auth.user.id, email: auth.user.email ?? "" },
        input,
      ),
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    return {
      error:
        /^(This |Sorry,|Your |An estimate|A quote|Every cart|One or more)/.test(
          message,
        )
          ? message
          : "Could not verify this cart. Check availability and retry.",
    };
  }
}

export async function prepareCartPaymentAction(
  input: PrepareAuthoritativeCartPaymentInput,
): Promise<PrepareCartPaymentResult> {
  const auth = await requireUser("/cart/delivery");
  const headersList = await headers();
  const clientIp =
    (headersList.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ||
    "unknown";
  const rateLimit = await rateLimitCheck(
    `prepare_authoritative_cart_payment:${auth.user.id}:${clientIp}`,
    60,
    10,
  );
  if (!rateLimit.success) {
    throw new Error("Too many requests. Please wait a moment and try again.");
  }

  return prepareAuthoritativeCartPayment(
    { userId: auth.user.id, email: auth.user.email ?? "" },
    input,
  );
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function prepareLegacyCartPaymentAction(
  input: CreateCartOrderInput,
): Promise<PrepareCartPaymentResult> {
  const auth = await requireUser("/cart/delivery");
  const adminSupabase = createAdminSupabaseClient();

  if (input.items.length === 0) {
    throw new Error("Your cart is empty. Add items before ordering.");
  }

  const addressErrors = validateAddressFields({
    fullName: input.fullName,
    phone: input.phone,
    addressLine1: input.addressLine1,
    addressLine2: input.addressLine2,
    city: input.city,
    state: input.state,
    pincode: input.pincode,
    landmark: input.landmark,
  });
  if (Object.keys(addressErrors).length > 0) {
    throw new Error("Complete the delivery address before placing the order.");
  }

  const grandTotal = input.grandTotal ?? input.finalPrice ?? 0;
  if (grandTotal <= 0)
    throw new Error("Order total must be greater than zero.");
  const amountPaise = Math.round(grandTotal * 100);

  const addressData = {
    fullName: input.fullName.trim(),
    phone: normalizePhone(input.phone),
    addressLine1: input.addressLine1.trim(),
    addressLine2: input.addressLine2?.trim() ?? "",
    city: input.city.trim(),
    state: input.state.trim(),
    pincode: input.pincode.trim(),
    landmark: input.landmark?.trim() ?? "",
  };

  const capture = await createQuoteCapture({
    userId: auth.user.id,
    amountPaise,
    draftData: {
      type: "cart",
      itemCount: input.items.length,
    } as unknown as Record<string, unknown>,
    addressData,
    configData: { type: "cart" } as unknown as Record<string, unknown>,
    pricingData: {
      subtotal: input.subtotal,
      cartDiscountAmount: input.cartDiscountAmount ?? 0,
      cartDiscountPercent: input.cartDiscountPercent ?? 0,
      couponDiscountAmount: input.couponDiscountAmount ?? 0,
      couponCode: input.couponCode ?? null,
      couponId: input.couponId ?? null,
      couponDiscountType: input.couponDiscountType ?? null,
      offerId: input.offerId ?? null,
      offerDiscountAmount: input.offerDiscountAmount ?? 0,
      offerName: input.offerName ?? null,
      offerCode: input.offerCode ?? null,
      offerDiscountType: input.offerDiscountType ?? null,
      finalPrice: input.finalPrice ?? 0,
      deliveryCharge: input.deliveryCharge ?? 0,
      grandTotal,
      discount: input.discount ?? 0,
      items: input.items.map((item) => ({
        quoteId: item.quoteId,
        fileUrl: item.fileUrl,
        fileName: item.fileName,
        material: item.material,
        color: item.color,
        quantity: item.quantity ?? 1,
        infill: item.infill,
        layerHeight: item.layerHeight,
        postProcessingLevel: item.postProcessingLevel,
        supports: item.supports,
        materialCost: item.materialCost ?? 0,
        machineCost: item.machineCost ?? 0,
        subtotal: item.subtotal ?? 0,
        postProcessingCharges: item.postProcessingCharges ?? 0,
        overheadPercentage: item.overheadPercentage ?? 0,
        overheadAmount: item.overheadAmount ?? 0,
        marginPercentage: item.marginPercentage ?? 0,
        marginAmount: item.marginAmount ?? 0,
        totalPrice: item.totalPrice ?? 0,
        cartDiscountAmount: item.cartDiscountAmount ?? 0,
        cartDiscountPercent: item.cartDiscountPercent ?? 0,
        finalPrice: item.finalPrice ?? 0,
        deliveryCharge: item.deliveryCharge ?? 0,
        grandTotal: item.grandTotal ?? 0,
        price: item.price,
        estimatedTime: item.estimatedTime,
        weight: item.weight,
        modelVolumeMm3: item.modelVolumeMm3 ?? 0,
        difficultyFactor: item.difficultyFactor ?? 1,
        dimensions: item.dimensions,
      })),
    } as unknown as Record<string, unknown>,
    modelMetadata: {} as Record<string, unknown>,
  });

  const razorpayConfig = getRazorpayConfig();
  if (!razorpayConfig) throw new Error("Payment gateway is not configured.");

  const receipt = makeReceipt(
    capture.reference.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 10) || "CC",
    1,
  );

  const providerOrder = await createRazorpayOrder({
    amountPaise,
    currency: "INR",
    receipt,
    notes: {
      quote_capture_reference: capture.reference,
      internal_order_type: "custom_quote",
      user_id: auth.user.id,
    },
  });

  const paymentAttempt = await upsertPaymentAttempt({
    internal_order_type: "custom_quote",
    internal_order_id: capture.reference,
    customer_id: auth.user.id,
    provider: "razorpay",
    payment_purpose: "custom_quote_full_payment",
    provider_order_id: providerOrder.id,
    provider_payment_id: null,
    amount_paise: amountPaise,
    currency: "INR",
    status: "created",
    attempt_number: 1,
    idempotency_key: `cc-${capture.reference}-${Date.now()}`,
    receipt,
    failure_code: null,
    failure_description: null,
    payment_method: null,
    captured_at: null,
    failed_at: null,
    metadata: {
      quote_capture_reference: capture.reference,
      customer: {
        name: input.fullName.trim(),
        email: auth.user.email ?? "",
        contact: normalizePhone(input.phone),
      },
      // Meta pixel identifiers stored for server-side CAPI match quality
      ...(input.fbp ? { meta_fbp: input.fbp } : {}),
      ...(input.fbc ? { meta_fbc: input.fbc } : {}),
    },
  });

  await updatePaymentAttemptStatus(
    paymentAttempt.id,
    paymentAttempt.status,
    "pending",
    {
      provider_order_id: providerOrder.id,
      metadata: { ...paymentAttempt.metadata, razorpay: providerOrder },
    },
    {
      actorId: auth.user.id,
      actorRole: "customer",
      reason: "Cart payment attempt created",
    },
  );

  await adminSupabase
    .from("quote_captures")
    .update({ payment_attempt_id: paymentAttempt.id })
    .eq("reference", capture.reference);

  await insertPaymentAuditLog({
    actor_id: auth.user.id,
    actor_role: "customer",
    action: "payment_attempt_created",
    entity_type: "custom_quote",
    entity_id: capture.reference,
    previous_state: null,
    new_state: {
      quote_capture_reference: capture.reference,
      payment_attempt_id: paymentAttempt.id,
      provider_order_id: providerOrder.id,
      amount_paise: amountPaise,
    },
  });

  return {
    reference: capture.reference,
    session: {
      keyId: getPublicRazorpayKeyId(),
      orderId: providerOrder.id,
      amount: amountPaise,
      currency: "INR",
    },
    customer: {
      name: input.fullName.trim(),
      email: auth.user.email ?? "",
      contact: normalizePhone(input.phone),
    },
  };
}

export async function verifyCartPaymentAndCreateOrder(params: {
  reference: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<{ orderId: string; orderNumber: string; itemCount: number }> {
  const auth = await requireUser("/cart/delivery");

  const signatureValid = verifyRazorpayCheckoutSignature({
    orderId: params.razorpayOrderId,
    paymentId: params.razorpayPaymentId,
    signature: params.razorpaySignature,
  });
  if (!signatureValid)
    throw new Error("Payment signature verification failed.");

  return finalizeCartPayment(params, auth);
}
