import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaults } from "../studio-pricing";
import { PUT } from "@/app/api/admin/settings/instant-quote/route";

const mock = vi.hoisted(() => ({
  auth: vi.fn(),
  update: vi.fn(),
  audit: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("@/lib/admin/request", () => ({ requireAdminRequest: mock.auth }));
vi.mock("@/lib/admin/auditLog", () => ({ logAdminAction: mock.audit }));
vi.mock("@/lib/settings", () => ({ invalidateSettingsCache: mock.invalidate }));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({ from: () => ({ update: mock.update }) }),
}));
vi.mock("../studio-settings", () => ({
  studioSettings: async () => ({
    id: "test",
    updated: "old",
    settings: { state: "Maharashtra" },
  }),
}));
const save = (patch: Record<string, unknown> = {}, updated = "old") =>
  PUT(
    new Request("https://test.local/api/admin/settings/instant-quote", {
      method: "PUT",
      headers: {
        Origin: "https://test.local",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        updated,
        settings: {
          studio_options: defaults,
          overhead_percent: 2,
          margin_percentage: 5,
          material_markup_percent: 0,
          minimum_order_value: 0,
          post_processing_multipliers: {
            none: 0,
            sanded: 0.15,
            "sanded-painted": 0.35,
          },
          cart_discount_enabled: true,
          cart_discount_tiers: [
            { minCartValue: 10000, discountPercent: 10 },
            { minCartValue: 5000, discountPercent: 5 },
          ],
          gst_enabled: false,
          gst_inclusive_pricing: true,
          cgst_percent: 0,
          sgst_percent: 0,
          delivery_charge_threshold: 500,
          default_delivery_charge: 99,
          ...patch,
        },
      }),
    }),
  );
describe("Studio Admin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mock.auth.mockResolvedValue({ user: { id: "admin" } });
    const chain = {
      eq: () => chain,
      select: () => chain,
      single: () => ({ data: { updated_at: "new" } }),
    };
    mock.update.mockReturnValue(chain);
  });
  it("requires admin and rejects stale revisions", async () => {
    mock.auth.mockResolvedValueOnce({
      response: new Response(null, { status: 403 }),
    });
    expect((await save()).status).toBe(403);
    expect((await save({}, "stale")).status).toBe(409);
    expect(mock.update).not.toHaveBeenCalled();
  });
  it("blocks negative amounts, duplicate overrides and incomplete GST", async () => {
    const entry = { material: "", printer: "A1", rate: 40 };
    expect(
      (
        await save({
          studio_options: { ...defaults, overrides: [entry, entry] },
        })
      ).status,
    ).toBe(400);
    expect((await save({ default_delivery_charge: -10 })).status).toBe(400);
    expect((await save({ gst_enabled: true })).status).toBe(400);
    expect(mock.update).not.toHaveBeenCalled();
  });
  it("whitelists pricing fields, sorts tiers, invalidates cache and records an audit entry", async () => {
    expect(
      (await save({ business_name: "unrelated", state: "outside" })).status,
    ).toBe(200);
    const saved = mock.update.mock.calls[0][0];
    expect(saved).not.toHaveProperty("business_name");
    expect(saved).not.toHaveProperty("state");
    expect(saved.cart_discount_tiers[0].minCartValue).toBe(5000);
    expect(mock.invalidate).toHaveBeenCalledOnce();
    expect(mock.audit).toHaveBeenCalledOnce();
  });
});
