import { connection } from "next/server";
import { getPublicQuoteMaterials } from "@/lib/public-materials";
import type { MaterialRate } from "./MaterialRates";

export async function getMaterialRates(): Promise<MaterialRate[]> {
  await connection();
  const materials = await getPublicQuoteMaterials();
  return materials.map((m) => ({
    id: m.id,
    name: m.name,
    price_per_gram: m.pricePerGram,
    density: m.density,
    machine_rate: m.machineRate,
    summary: m.summary,
    recommendedFor: m.recommendedFor,
    colors: m.colors
      .map((color) => color.name)
      .filter((name) => name !== "Default"),
  }));
}
