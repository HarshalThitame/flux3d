import "server-only";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import type { CartItem } from "@/lib/cart/types";
import { guestOwner } from "./studio-access";
import { pricePlate, type Plate, type StudioSettings } from "./studio-pricing";

export interface GuestPlate {
  item: CartItem;
  version: {
    id: string;
    expires_at: string;
    subtotal_paise: number;
    config: { quantity: number; printer: string };
    profile_versions?: { source: string };
    analysis_job_id?: string;
    analysis_result_id?: string;
    pricing_snapshot: { input: Plate; settings: StudioSettings };
    authoritative_metrics: {
      finishedPartWeightGrams: number;
      billableMaterialGrams: number;
      elapsedSeconds: number;
      plateCount: number;
    };
    model_metadata: {
      storagePath: string;
      digest: string;
      originals: {
        convertedDigest?: string;
        name: string;
        digest: string;
        size: number;
      }[];
    };
  };
}

export function repeatPlate(plate: GuestPlate, quantity: number): GuestPlate {
  const { item, version } = plate;
  const { settings, input: old } = version.pricing_snapshot;
  const input = { ...old, quantity };
  const price = pricePlate(input, settings);
  const grams = input.grams * quantity;
  const seconds = input.seconds * quantity;
  const metrics = version.authoritative_metrics;
  return {
    item: {
      ...item,
      quantity,
      config: item.config && { ...item.config, quantity },
      weight: grams,
      estimatedTime: seconds / 3600,
      price: price.priceBeforeTaxPaise / 100,
      totalPrice: price.priceBeforeTaxPaise / 100,
    },
    version: {
      ...version,
      config: { ...version.config, quantity },
      subtotal_paise: price.priceBeforeTaxPaise,
      pricing_snapshot: { ...price, input, settings },
      authoritative_metrics: {
        ...metrics,
        plateCount: quantity,
        billableMaterialGrams: grams,
        elapsedSeconds: seconds,
        finishedPartWeightGrams:
          (metrics.finishedPartWeightGrams / old.quantity) * quantity,
      },
    },
  };
}

export async function guestCart() {
  if (
    process.env.FLUX_STUDIO_GUEST_CART !== "1" ||
    process.env.FLUX_STUDIO_PRICING !== "1"
  )
    return null;
  const owner = await guestOwner();
  if (!owner) return null;
  const session = owner.slice(6);
  const { data, error } = await createAdminSupabaseClient()
    .from("studio_guest_cart")
    .select("id,plate,expires_at")
    .eq("session_id", session)
    .gt("expires_at", new Date().toISOString())
    .order("created_at")
    .order("id");
  if (error) throw Error("Unable to load your saved plates.");
  return {
    session,
    rows: (data ?? []) as {
      id: string;
      plate: GuestPlate;
      expires_at: string;
    }[],
  };
}
