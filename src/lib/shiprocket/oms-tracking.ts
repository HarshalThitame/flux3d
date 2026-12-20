import { createAdminClient } from "@/lib/supabase/admin";
import { ShiprocketError, trackShipment } from "./client";

export function normalizeAwb(value: unknown) {
  const awb = String(value ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{4,48}[A-Z0-9]$/.test(awb) ? awb : "";
}

export function orderStage(status: string) {
  const label = status
    .toUpperCase()
    .replace(/[-_–—:()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Shiprocket appends carrier-specific scan details, e.g. In Transit-EN-ROUTE.
  // Only match the leading stage so "RTO Delivered" never becomes Delivered.
  if (/^(?:IN TRANSIT|SHIPPED|PICKED UP|REACHED DESTINATION HUB)\b/.test(label))
    return "SHIPPED";
  if (/^OUT FOR DELIVERY\b/.test(label)) return "OUT_FOR_DELIVERY";
  switch (label) {
    case "RTO DELIVERED":
    case "RTO COMPLETED":
    case "RETURNED TO ORIGIN":
    case "RETURNED":
      return "RETURNED";
    case "DELIVERED":
      return "DELIVERED";
    case "PICKUP DONE":
    case "PICKUP COMPLETED":
    case "UNDELIVERED":
    case "RTO INITIATED":
    case "RTO IN TRANSIT":
      return "SHIPPED";
    default:
      return null;
  }
}

function record(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}
function timestamp(v: unknown) {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\d/.test(v)) return null;
  const t = Date.parse(
    /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(v)
      ? v.replace(" ", "T") + "+05:30"
      : v,
  );
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
function snapshot(
  awb: string,
  status: string,
  courier: string,
  source: string,
) {
  if (!status || status.length > 100 || !awb)
    throw new Error("Tracking unavailable");
  return {
    awb,
    status,
    courier: courier.slice(0, 100),
    stage: orderStage(status),
    source,
    url: "https://shiprocket.co/tracking/" + awb,
  };
}
export function parseTracking(payload: unknown, awb: string) {
  const root = record(payload);
  const row = record(root[awb] ?? root);
  const data = record(row.tracking_data ?? row);
  const tracks = Array.isArray(data.shipment_track)
    ? data.shipment_track.map(record)
    : [];
  const t = tracks.find((x) => normalizeAwb(x.awb_code ?? x.awb) === awb);
  if (
    !t ||
    typeof t.current_status !== "string" ||
    String(data.track_status) === "0"
  )
    throw new Error("No matching AWB");
  return {
    ...snapshot(
      awb,
      t.current_status.trim(),
      String(t.courier_name ?? ""),
      "api",
    ),
    eta: timestamp(t.edd ?? data.etd),
    pickup: timestamp(t.pickup_date),
    delivered: timestamp(t.delivered_date),
    event: timestamp(t.current_status_updated_at),
  };
}

// Rate-limit fallback: require the provider's explicit tracking ID and current
// status elements. Never infer delivery from an activity, script or timeline.
export function parsePublicTracking(html: string, awb: string) {
  const code = html.match(
    /<span class=["']tracking_id [^"']*["']>\s*([A-Za-z0-9-]+)\s*<\/span>/i,
  )?.[1];
  const status = html.match(
    /<p [^>]*id=['"]shipment_status['"][^>]*>\s*(?:<!--[\s\S]*?-->\s*)?<span [^>]*>\s*([a-zA-Z _-]+)\s*<\/span>/i,
  )?.[1];
  const courier = html.match(
    /class="[^"]*courier_logo[^"]*"[\s\S]{0,700}?<b>([^<>]{1,80})<\/b>/i,
  )?.[1];
  if (!status || normalizeAwb(code) !== awb)
    throw new Error("Unverified tracking page");
  return snapshot(awb, status.trim(), courier?.trim() ?? "", "tracking page");
}
export async function lookupTracking(input: string) {
  const awb = normalizeAwb(input);
  if (!awb) throw new Error("Invalid AWB");
  try {
    return parseTracking(await trackShipment(awb), awb);
  } catch (e) {
    if (!(e instanceof ShiprocketError) || e.status !== 429) throw e;
    const r = await fetch("https://shiprocket.co/tracking/" + awb, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw e;
    return parsePublicTracking(await r.text(), awb);
  }
}
export async function syncCustomAwb(
  awb: string,
  orderId?: string,
  actor?: string,
) {
  const db = createAdminClient();
  if (!orderId) {
    const { data, error } = await db
      .from("oms_shipments")
      .select("order_id")
      .eq("awb_number", awb)
      .eq("shiprocket_enabled", true)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    orderId = data.order_id;
  }
  const checked = new Date().toISOString();
  const tracking = await lookupTracking(awb);
  const { data, error } = await db.rpc("sync_oms_shiprocket", {
    p_order: orderId,
    p_actor: actor ?? null,
    p_tracking: tracking,
    p_checked: checked,
  });
  if (error) throw error;
  return data;
}
