import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import Navbar from "@/components/Navbar";
import { guestCart } from "@/lib/quote/studio-guest-cart";
import { mergeStudioCart } from "./merge-studio";
import GuestStudioCart from "./GuestStudioCart";
import CartClient from "@/components/cart/CartClient";
import { getCurrentUserProfile } from "@/lib/auth/server";
import { getPublicQuoteMaterials } from "@/lib/public-materials";
import { CartProvider } from "@/lib/cart/context";
import { absoluteUrl } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return {
    title: `${settings.businessName} — Shopping Cart`,
    description:
      settings.businessDescription ||
      "Review your 3D print items in cart, modify settings, and proceed to delivery with multiple items.",
    alternates: {
      canonical: "/cart",
    },
    robots: {
      index: false,
      follow: false,
    },
    openGraph: {
      title: `${settings.businessName} — Shopping Cart`,
      description:
        settings.businessDescription ||
        "Review your 3D print items and proceed to delivery.",
      url: absoluteUrl("/cart"),
    },
  };
}

export default async function CartPage({
  searchParams,
}: {
  searchParams: Promise<{ transfer?: string; classic?: string }>;
}) {
  const query = await searchParams;
  const [auth, materials, settings] = await Promise.all([
    getCurrentUserProfile(),
    getPublicQuoteMaterials(),
    getSettings(),
  ]);

  const guest = await guestCart();
  const history =
    guest &&
    !auth &&
    !guest.rows.length &&
    process.env.FLUX_STUDIO_GUEST_CHECKOUT === "1" &&
    (
      await (
        await import("@/lib/admin/server")
      )
        .createAdminSupabaseClient()
        .from("studio_guest_purchases")
        .select("id")
        .eq("session_id", guest.session)
        .limit(1)
    ).data?.length;
  if (!auth && (guest?.rows.length || history) && !query.classic)
    return (
      <>
        <Navbar transparent />
        <GuestStudioCart cart={guest} />
      </>
    );

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#070b1d]">
      <Navbar transparent />
      {!!guest?.rows.length && (
        <div className="mx-auto max-w-5xl px-5 pt-28">
          {auth ? (
            <form
              action={mergeStudioCart}
              className="rounded-2xl bg-violet-50 p-5 text-sm"
            >
              <p>
                {query.transfer === "failed"
                  ? "Transfer incomplete. Check your connection and retry when slicing finishes."
                  : "This browser has a saved guest print project."}
              </p>
              <button className="mt-3 rounded-xl bg-violet-700 px-4 py-3 text-white">
                Add guest plates to my account
              </button>
            </form>
          ) : (
            <a className="text-violet-700 underline" href="/cart">
              View your Studio guest cart
            </a>
          )}
        </div>
      )}
      <CartProvider
        initialSettings={{
          cartDiscountEnabled: settings.cartDiscountEnabled,
          cartDiscountTiers: settings.cartDiscountTiers,
          deliveryChargeThreshold: settings.deliveryChargeThreshold,
          defaultDeliveryCharge: settings.defaultDeliveryCharge,
        }}
      >
        <CartClient user={auth?.profile ?? null} materials={materials} />
      </CartProvider>
    </div>
  );
}
