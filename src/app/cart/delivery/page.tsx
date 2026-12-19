import "@/app/print-journey.css";
import { studioPaymentsAvailable } from "@/lib/payments/studio-mode";
import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import Link from "next/link";
import { projectIds, projectItems } from "@/lib/cart/studio-project";
import type { CartItem } from "@/lib/cart/types";
import Navbar from "@/components/Navbar";
import CartDeliveryClient from "@/components/cart/CartDeliveryClient";
import { requireUser } from "@/lib/auth/server";
import { isMissingSupabaseTableError } from "@/lib/quote/supabase-errors";
import { CartProvider } from "@/lib/cart/context";
import type { SavedAddress } from "@/lib/orders";
import { absoluteUrl } from "@/lib/site";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return {
    title: `${settings.businessName} — Delivery Details`,
    description:
      settings.businessDescription ||
      "Review your cart items, choose a saved delivery address or add a new one, and submit your multi-item 3D print order.",
    alternates: {
      canonical: "/cart/delivery",
    },
    robots: {
      index: false,
      follow: false,
    },
    openGraph: {
      title: `${settings.businessName} — Delivery Details`,
      description:
        settings.businessDescription ||
        "Complete delivery details and shipping estimate for your multi-item 3D print order.",
      url: absoluteUrl("/cart/delivery"),
    },
  };
}

type DeliveryAddressRow = {
  id: string;
  full_name: string;
  phone: string;
  address_line_1: string;
  address_line_2: string | null;
  city: string;
  state: string;
  pincode: string;
  landmark: string | null;
  created_at: string;
  updated_at: string | null;
};

export default async function CartDeliveryPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[] }>;
}) {
  const { project } = await searchParams;
  const selection = Array.isArray(project) ? "" : project;
  const settingsRequest = getSettings();
  const [auth, supabase] = await Promise.all([
    requireUser(
      selection
        ? "/cart/delivery?project=" + encodeURIComponent(selection)
        : "/cart/delivery",
    ),
    createServerSupabaseClient(),
  ]);
  const ids = selection === undefined ? [] : projectIds(selection);
  const [settings, { data, error }, projectResult] = await Promise.all([
    settingsRequest,
    supabase
      .from("addresses")
      .select(
        "id, full_name, phone, address_line_1, address_line_2, city, state, pincode, landmark, created_at, updated_at",
      )
      .eq("user_id", auth.user.id)
      .order("is_default", { ascending: false })
      .order("updated_at", { ascending: false }),
    ids.length
      ? supabase
          .from("cart_items")
          .select("id,quantity,payload")
          .eq("user_id", auth.user.id)
          .eq("cart_type", "quote")
          .eq("status", "active")
          .in("id", ids)
      : null,
  ]);

  // Buy Now writes these rows before redirecting. Load just this user's plates
  // alongside addresses, without waiting for browser auth or a guest cart merge.
  const plates = projectItems(
    (projectResult?.data ?? []).flatMap((row) => {
      const item = row.payload as CartItem | null;
      if (
        !item?.studio ||
        item.quoteVersionId !== row.id ||
        !Number.isFinite(item.price)
      )
        return [];
      return [{ ...item, quantity: row.quantity, serverLineId: row.id }];
    }),
    selection,
  );
  if (selection !== undefined && !plates.length) {
    return (
      <main className="print-journey grid min-h-screen place-content-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-bold">
          {projectResult?.error
            ? "Couldn’t load your project"
            : "This project is no longer in your cart"}
        </h1>
        <p>Check your cart before starting another slice.</p>
        <Link className="underline" href="/cart">
          View cart
        </Link>
        {projectResult?.error && (
          <a
            className="underline"
            href={"/cart/delivery?project=" + encodeURIComponent(selection)}
          >
            Try again
          </a>
        )}
      </main>
    );
  }

  if (error && !isMissingSupabaseTableError(error, "addresses")) {
    console.error("[cart-delivery] Failed to load saved addresses:", error);
  }

  const savedAddresses = ((data ?? []) as DeliveryAddressRow[]).map(
    (address): SavedAddress => ({
      id: address.id,
      fullName: address.full_name,
      phone: address.phone,
      addressLine1: address.address_line_1,
      addressLine2: address.address_line_2 ?? "",
      city: address.city,
      state: address.state,
      pincode: address.pincode,
      landmark: address.landmark ?? "",
      createdAt: address.created_at,
      updatedAt: address.updated_at ?? address.created_at,
    }),
  );

  return (
    <div className="print-journey min-h-screen">
      <Navbar transparent />
      <CartProvider
        key={auth.user.id + ":" + (selection ?? "cart")}
        checkoutProject={
          selection === undefined
            ? undefined
            : { userId: auth.user.id, items: plates }
        }
        initialSettings={{
          cartDiscountEnabled: settings.cartDiscountEnabled,
          cartDiscountTiers: settings.cartDiscountTiers,
          deliveryChargeThreshold: settings.deliveryChargeThreshold,
          defaultDeliveryCharge: settings.defaultDeliveryCharge,
        }}
      >
        <CartDeliveryClient
          studioPaymentsEnabled={studioPaymentsAvailable()}
          selection={selection}
          user={auth.profile}
          savedAddresses={savedAddresses}
          supportEmail={settings.supportEmail}
        />
      </CartProvider>
    </div>
  );
}
