import ShopProgress from "@/components/shop/ShopProgress";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { ArrowLeft, MapPin } from "lucide-react";
import ShopShell from "@/components/shop/ShopShell";
import PaymentPageClient from "./PaymentPageClient";
import { getCurrentUserProfile } from "@/lib/auth/server";
import { absoluteUrl } from "@/lib/site";
import { getSettings } from "@/lib/settings";
import { buildPublicBusinessProfile } from "@/lib/public-business";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import {
  formatPaise,
  readOrderMoney,
  type ShopMoney,
} from "@/lib/shop/financials";
import {
  isShopOrderPaid,
  mapShopOrderRow,
  type ShopOrder,
} from "@/lib/shop/orders";
import { verifyGuestOrderAccess } from "@/lib/shop/guest-access";

export const dynamic = "force-dynamic";

type PaymentPageProps = {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ token?: string }>;
};

export async function generateMetadata({
  params,
}: PaymentPageProps): Promise<Metadata> {
  const { orderId } = await params;
  return {
    title: "Secure Payment — 3D Shop",
    description:
      "Review your Flux3D order summary and complete payment through Razorpay Checkout.",
    alternates: { canonical: absoluteUrl(`/3d-shop/payment/${orderId}`) },
    robots: {
      index: false,
      follow: false,
    },
  };
}

async function getOrder(orderId: string) {
  const supabase = createAdminSupabaseClient();
  const { data, error } = await supabase
    .from("shelf_orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? { order: mapShopOrderRow(data), row: data } : null;
}

function getPrimaryImage(order: ShopOrder) {
  return (
    order.items.find((item) => item.productThumbnail)?.productThumbnail ?? null
  );
}

const SHOP_PAYMENT_THEME = {
  accent: "#101111",
  accentFaint: "rgba(201, 169, 98, 0.1)",
  accentBorder: "rgba(201, 169, 98, 0.2)",
  accentText: "#101111",
  buttonBg: "#111111",
  buttonHoverBg: "#333333",
  buttonShadow: "none",
  containerBorder: "rgba(0, 0, 0, 0.08)",
  containerBg: "rgba(255, 255, 255, 0.8)",
  containerRadius: "12px",
};

export default async function RazorpayShopPaymentPage({
  params,
  searchParams,
}: PaymentPageProps) {
  const { orderId } = await params;
  const { token: guestToken } = await searchParams;
  const auth = await getCurrentUserProfile();
  const record = await getOrder(orderId);
  if (!record) notFound();
  const { order } = record;

  // Authorization: logged-in orders require the owner; guest orders (no
  // user_id) require the guest access token issued at checkout.
  let customerEmail = auth?.profile.email ?? "";
  if (order.user_id) {
    if (!auth || auth.profile.id !== order.user_id) {
      redirect(`/login?next=/3d-shop/payment/${encodeURIComponent(orderId)}`);
    }
  } else {
    const access = await verifyGuestOrderAccess(order.id, guestToken ?? "");
    if (!access) notFound();
    customerEmail =
      (order.payment_snapshot && typeof order.payment_snapshot === "object"
        ? String(
            (order.payment_snapshot as Record<string, unknown>).guestEmail ??
              "",
          )
        : "") || order.shipping_address.phone;
  }

  const isGuestOrder = !order.user_id;

  if (isShopOrderPaid(order.payment_status)) {
    redirect(
      isGuestOrder
        ? `/3d-shop/track/${order.id}?token=${encodeURIComponent(guestToken ?? "")}`
        : `/3d-shop/order/${order.id}`,
    );
  }

  const settings = await getSettings();
  const profile = buildPublicBusinessProfile(settings);
  const primaryImage = getPrimaryImage(order);
  let savedMoney: ShopMoney;
  try {
    savedMoney = readOrderMoney(record.row);
  } catch (error) {
    return (
      <ShopShell transparentNav>
        <main className="mx-auto max-w-2xl px-6 py-24">
          <h1 className="text-2xl font-semibold">Review your order total</h1>
          <p role="alert" className="mt-4 text-sm leading-6">
            {error instanceof Error
              ? error.message
              : "This order needs a pricing review before payment."}
          </p>
          <p className="mt-4 text-sm">
            Order {order.order_number} · Contact {profile.supportEmail} for
            help.
          </p>
          <Link
            href="/3d-shop/checkout"
            className="mt-6 inline-block underline"
          >
            Return to checkout
          </Link>
        </main>
      </ShopShell>
    );
  }

  return (
    <ShopShell transparentNav>
      <main className="shop-purchase w-full px-4 pb-24 pt-6 md:px-8 lg:px-16">
        <div className="mx-auto max-w-7xl">
          <ShopProgress current="Payment" />
          <h1>Secure payment</h1>
          <div className="flex gap-4 items-center py-6">
            {primaryImage && (
              <Image
                src={primaryImage}
                alt=""
                width={84}
                height={84}
                className="size-20 rounded-lg object-cover"
              />
            )}
            <div>
              <p className="text-sm">Order {order.order_number}</p>
              <h2 className="text-xl">
                {order.items[0]?.productName}
                {order.items.length > 1 && ` + ${order.items.length - 1} more`}
              </h2>
            </div>
          </div>
        </div>
        <div className="mx-auto max-w-7xl lg:grid lg:grid-cols-[1fr_1.2fr] lg:gap-10 lg:items-start">
          <section className="space-y-6">
            <div className="bg-white border border-black/15 rounded-xl p-5 md:p-8">
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-xl text-neutral-900 font-bold">
                  Shipping Details
                </h3>
                <MapPin className="w-4 h-4 text-[#101111]" />
              </div>
              <div className="space-y-6">
                <div className="flex justify-between items-start">
                  <span className="text-sm text-neutral-500 tracking-wide">
                    Recipient
                  </span>
                  <span className="text-sm font-medium text-[#111111] text-right tracking-wide">
                    {order.shipping_address.name}
                  </span>
                </div>
                <div className="flex justify-between items-start">
                  <span className="text-sm text-neutral-500 tracking-wide">
                    Address
                  </span>
                  <span className="text-sm font-medium text-[#111111] text-right max-w-[200px] leading-relaxed tracking-wide">
                    {order.shipping_address.line1}
                    {order.shipping_address.line2
                      ? `, ${order.shipping_address.line2}`
                      : ""}
                    <br />
                    {order.shipping_address.city},{" "}
                    {order.shipping_address.state}{" "}
                    {order.shipping_address.pincode}
                  </span>
                </div>
              </div>
            </div>

            <Link
              href="/3d-shop/cart"
              className="hidden lg:inline-flex items-center gap-3 text-xs font-semibold uppercase tracking-widest text-neutral-500 transition hover:text-[#111111]"
            >
              <ArrowLeft className="h-4 w-4" />
              Return to Cart
            </Link>
          </section>

          <aside
            className="mt-6 lg:mt-0"
            style={
              {
                "--shop-text-primary": "#111111",
                "--shop-text-muted": "#6b7280",
                "--shop-bg-base": "#ffffff",
              } as React.CSSProperties
            }
          >
            <PaymentPageClient
              orderId={order.id}
              createOrderEndpoint="/api/payments/razorpay/create-order"
              verifyEndpoint="/api/payments/razorpay/verify"
              statusEndpoint={`/api/payments/status/shop_order/${order.id}`}
              successHref={
                isGuestOrder
                  ? `/3d-shop/track/${order.id}?token=${encodeURIComponent(guestToken ?? "")}`
                  : `/3d-shop/order-success?orderId=${order.id}`
              }
              orderNumber={order.order_number}
              amountPaise={savedMoney.totalPaise}
              currency="INR"
              title="Payment"
              subtitle=""
              supportEmail={profile.supportEmail}
              supportPhone={profile.supportPhone}
              authHeaders={
                isGuestOrder
                  ? { "x-guest-order-token": guestToken ?? "" }
                  : undefined
              }
              customer={{
                name: order.shipping_address.name,
                email: customerEmail,
                contact: order.shipping_address.phone,
              }}
              orderSummary={
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-neutral-500 font-light tracking-wide">
                      Subtotal
                    </span>
                    <span className="text-[#111111] tracking-wide">
                      {formatPaise(savedMoney.subtotalPaise)}
                    </span>
                  </div>
                  {savedMoney.couponDiscountPaise > 0 && (
                    <div className="flex items-center justify-between text-sm text-[#101111]">
                      <span className="font-light tracking-wide">
                        {order.coupon_code
                          ? `Coupon (${order.coupon_code})`
                          : "Discount"}
                      </span>
                      <span className="tracking-wide">
                        -{formatPaise(savedMoney.couponDiscountPaise)}
                      </span>
                    </div>
                  )}
                  {savedMoney?.offerDiscountPaise ? (
                    <div className="flex items-center justify-between text-sm text-[#101111]">
                      <span className="font-light tracking-wide">
                        Automatic offer
                      </span>
                      <span className="tracking-wide">
                        -{formatPaise(savedMoney.offerDiscountPaise)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-neutral-500 font-light tracking-wide">
                      Shipping
                    </span>
                    <span className="text-[#111111] tracking-wide">
                      {savedMoney.shippingPaise === 0
                        ? "Complimentary"
                        : formatPaise(savedMoney.shippingPaise)}
                    </span>
                  </div>
                  {savedMoney?.cgstPaise ? (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-neutral-500 font-light tracking-wide">
                        CGST
                      </span>
                      <span className="text-[#111111] tracking-wide">
                        {formatPaise(savedMoney.cgstPaise)}
                      </span>
                    </div>
                  ) : null}
                  {savedMoney?.sgstPaise ? (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-neutral-500 font-light tracking-wide">
                        SGST
                      </span>
                      <span className="text-[#111111] tracking-wide">
                        {formatPaise(savedMoney.sgstPaise)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between pt-5 mt-5 border-t border-black/10">
                    <span className="text-xs font-semibold tracking-widest uppercase text-neutral-500">
                      Total
                    </span>
                    <span className="text-2xl font-light tracking-wider text-[#111111]">
                      {formatPaise(savedMoney.totalPaise)}
                    </span>
                  </div>
                </div>
              }
              themeColor="#101111"
              theme={SHOP_PAYMENT_THEME}
            />
          </aside>

          <div className="mt-12 text-center lg:hidden">
            <Link
              href="/3d-shop/cart"
              className="inline-flex items-center gap-3 text-[10px] font-bold uppercase tracking-widest text-neutral-500 transition hover:text-[#111111]"
            >
              <ArrowLeft className="h-3 w-3" />
              Return to Cart
            </Link>
          </div>
        </div>
      </main>
    </ShopShell>
  );
}
