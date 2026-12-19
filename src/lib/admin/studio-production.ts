import "server-only";
import { createAdminSupabaseClient } from "./server";
import { storedManifest } from "@/lib/quote/studio-sources";

const fields = {
  printer: "Printer",
  layer: "Layer height (mm)",
  infill: "Infill (%)",
  walls: "Wall loops",
  pattern: "Infill pattern",
  support: "Support mode",
  brim: "Brim",
  top_shell_layers: "Top shell layers",
  bottom_shell_layers: "Bottom shell layers",
  seam_position: "Seam position",
  wall_generator: "Wall generator",
  ironing_type: "Ironing",
  support_threshold_angle: "Support angle (°)",
  raft_layers: "Raft layers",
  outer_wall_speed: "Outer wall (mm/s)",
  inner_wall_speed: "Inner wall (mm/s)",
  initial_layer_speed: "Initial layer (mm/s)",
  sparse_infill_speed: "Sparse infill (mm/s)",
};
export type ProductionDetails = {
  costs: {
    material: number;
    machine: number;
    setup: number;
    overhead: number;
    margin: number;
  };
  printer: string;
  dimensions: string;
  grams: number;
  seconds: number;
  slicer: string;
  files: {
    name: string;
    size: number;
    convertedDigest?: string;
    digest: string;
  }[];
  settings: { label: string; value: string }[];
};
export async function productionForOrders(ids: string[], owner: string) {
  const details: Record<string, ProductionDetails> = {};
  if (!ids.length) return details;
  const { data, error } = await createAdminSupabaseClient()
    .from("quote_versions")
    .select(
      "order_id,model_metadata,config,authoritative_metrics,profile_versions,pricing_snapshot",
    )
    .eq("user_id", owner)
    .eq("status", "accepted")
    .eq("profile_versions->>source", "studio-v2")
    .in("order_id", ids);
  if (error) throw Error("Could not load Studio production settings.");
  return describeProduction(data ?? []);
}
type ProductionRow = {
  order_id: string;
  config: { process?: Record<string, unknown>; printer: string };
  model_metadata: {
    dimensionsMm: { x: number; y: number; z: number };
    originals: unknown;
  };
  pricing_snapshot: Record<string, number>;
  authoritative_metrics: {
    billableMaterialGrams: number;
    elapsedSeconds: number;
  };
  profile_versions: { slicer?: string };
};
function describeProduction(data: ProductionRow[]) {
  const details: Record<string, ProductionDetails> = {};
  for (const row of data) {
    const process = row.config.process ?? {};
    const dims = row.model_metadata.dimensionsMm;
    const originals = storedManifest.safeParse(row.model_metadata.originals);
    const price = row.pricing_snapshot ?? {};
    details[row.order_id] = {
      costs: {
        material: Number(price.materialPaise ?? 0) / 100,
        machine: Number(price.machinePaise ?? 0) / 100,
        setup: Number(price.setupPaise ?? 0) / 100,
        overhead: Number(price.overheadPaise ?? 0) / 100,
        margin: Number(price.marginPaise ?? 0) / 100,
      },
      printer: String(row.config.printer),
      dimensions: [dims.x, dims.y, dims.z].join(" × ") + " mm",
      grams: Number(row.authoritative_metrics.billableMaterialGrams),
      seconds: Number(row.authoritative_metrics.elapsedSeconds),
      slicer: String(row.profile_versions.slicer ?? "Preset"),
      files: originals.success ? originals.data : [],
      settings: Object.entries(fields).map(([k, label]) => ({
        label,
        value: String(process[k] ?? "Printer preset"),
      })),
    };
  }
  return details;
}

export async function guestProduction(ids: string[]) {
  if (!ids.length) return null;
  const db = createAdminSupabaseClient();
  const { data: orders, error } = await db
    .from("orders")
    .select("id,studio_purchase_id,studio_plate_id")
    .in("id", ids)
    .not("studio_purchase_id", "is", null);
  if (error) throw Error("Could not load guest production files.");
  if (!orders?.length) return null;
  const { data } = await db
    .from("studio_guest_purchases")
    .select("plates,contact")
    .eq("id", orders[0].studio_purchase_id)
    .not("paid_at", "is", null)
    .single();
  if (!data) return null;
  const rows: ProductionRow[] = orders.map((order) => {
    const line = data.plates.find(
      (p: { id: string }) => p.id === order.studio_plate_id,
    );
    if (!line) throw Error("Missing guest plate");
    return { ...line.plate.version, order_id: order.id };
  });
  return {
    email: String(data.contact.email),
    production: describeProduction(rows),
  };
}
