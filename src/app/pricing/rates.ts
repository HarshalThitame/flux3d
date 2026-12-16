import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { MaterialRate } from "./MaterialRates";

// A listed material can be priced by enquiry before it has a machine profile.
const publishedRates = [
  ["PLA", 3.4],
  ["PETG", 4],
  ["ABS", 6],
  ["ASA", 7],
  ["TPU", 7.5],
] as const;

export function includeEnquiryRates(rows: MaterialRate[]): MaterialRate[] {
  const remaining = new Map(
    rows.map((row) => [row.name.trim().toUpperCase(), row]),
  );
  const primary = publishedRates.map(([name, price_per_gram]) => {
    const configured = remaining.get(name);
    remaining.delete(name);
    return (
      configured ?? { name, price_per_gram, density: null, machine_rate: null }
    );
  });
  return [...primary, ...remaining.values()];
}

export async function getMaterialRates(): Promise<MaterialRate[]> {
  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("materials")
      .select("name, price_per_gram, density, machine_rate")
      .order("price_per_gram", { ascending: true });

    if (error) {
      console.error("[pricing] Failed to load material rates:", error);
      return [];
    }

    return ((data ?? []) as MaterialRate[]).filter(
      (material) =>
        material.name &&
        Number.isFinite(material.price_per_gram) &&
        material.price_per_gram > 0,
    );
  } catch (error) {
    console.error("[pricing] Failed to load material rates:", error);
    return [];
  }
}
