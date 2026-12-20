import { expect, it, vi } from "vitest";
import {
  normalizeAwb,
  orderStage,
  parseTracking,
  parsePublicTracking,
  syncCustomAwb,
} from "../oms-tracking";
const mock = vi.hoisted(() => ({ fetch: vi.fn(), rpc: vi.fn() }));
vi.mock("../client", () => ({
  trackShipment: mock.fetch,
  ShiprocketError: class extends Error {},
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc: mock.rpc }),
}));
const awb = "SF123456SRF";
const example = {
  tracking_data: {
    track_status: 1,
    shipment_track: [
      {
        awb_code: awb,
        current_status: "In Transit",
        courier_name: "Carrier",
        pickup_date: "2026-12-18 12:30:00",
      },
    ],
    shipment_track_activities: [{ status: "Delivered" }],
  },
};
it("preserves the full AWB and uses current status", () => {
  expect(normalizeAwb(" sf123456srf ")).toBe(awb);
  expect(parseTracking(example, awb)).toMatchObject({
    stage: "SHIPPED",
    pickup: "2026-12-18T07:00:00.000Z",
  });
  expect(() => parseTracking(example, "OTHER11")).toThrow();
});
it.each([
  ["In Transit-EN-ROUTE", "SHIPPED"],
  ["IN_TRANSIT (Reached hub)", "SHIPPED"],
  ["In Transit – Delayed", "SHIPPED"],
  ["Out for delivery - assigned", "OUT_FOR_DELIVERY"],
  ["RTO Out for Delivery", null],
  ["Not Delivered", null],
  ["RTO Delivered", "RETURNED"],
  ["Undelivered", "SHIPPED"],
  ["Pickup Scheduled", null],
  ["AWB Assigned", null],
  ["OUT_FOR_DELIVERY", "OUT_FOR_DELIVERY"],
  ["Delivered", "DELIVERED"],
  ["Cancelled", null],
])("handles %s", (label, stage) => expect(orderStage(label!)).toBe(stage));
it("rejects mismatched page IDs and ignores scripts", () => {
  const html =
    '<p id="shipment_status"><span class="a">In Transit</span></p><span class="tracking_id x">SF123456SRF</span><script>Delivered</script>';
  expect(parsePublicTracking(html, awb).stage).toBe("SHIPPED");
  expect(() => parsePublicTracking(html, "OTHER11")).toThrow();
});
it("rechecks tracking before linking", async () => {
  mock.fetch.mockResolvedValue(example);
  mock.rpc.mockResolvedValue({ data: { status: "In Transit" } });
  await syncCustomAwb(awb, "order", "admin");
  expect(mock.rpc).toHaveBeenCalledWith(
    "sync_oms_shiprocket",
    expect.objectContaining({
      p_actor: "admin",
      p_tracking: expect.objectContaining({ awb, stage: "SHIPPED" }),
    }),
  );
});
