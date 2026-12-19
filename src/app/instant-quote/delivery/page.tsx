import "@/app/print-journey.css";
import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import Navbar from "@/components/Navbar";
import DeliveryStepClient from "@/components/instant-quote/DeliveryStepClient";
import { requireUser } from "@/lib/auth/server";
import { isMissingSupabaseTableError } from "@/lib/quote/supabase-errors";
import type { SavedAddress } from "@/lib/orders";
import { absoluteUrl } from "@/lib/site";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return {
    title: `${settings.businessName} — Delivery Details`,
    description:
      settings.businessDescription ||
      "Review your quote, choose a saved delivery address or add a new one, and submit your 3D print request.",
    alternates: {
      canonical: "/instant-quote/delivery",
    },
    robots: {
      index: false,
      follow: false,
    },
    openGraph: {
      title: `${settings.businessName} — Delivery Details`,
      description:
        settings.businessDescription ||
        "Complete delivery details and shipping estimate for your 3D print request.",
      url: absoluteUrl("/instant-quote/delivery"),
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

export default async function DeliveryPage() {
  const [auth, settings] = await Promise.all([
    requireUser("/instant-quote/delivery"),
    getSettings(),
  ]);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("addresses")
    .select(
      "id, full_name, phone, address_line_1, address_line_2, city, state, pincode, landmark, created_at, updated_at",
    )
    .eq("user_id", auth.user.id)
    .order("is_default", { ascending: false })
    .order("updated_at", { ascending: false });

  if (error && !isMissingSupabaseTableError(error, "addresses")) {
    console.error("[delivery] Failed to load saved addresses:", error);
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
      <DeliveryStepClient
        user={auth.profile}
        savedAddresses={savedAddresses}
        supportEmail={settings.supportEmail}
      />
    </div>
  );
}
