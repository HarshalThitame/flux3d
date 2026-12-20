import { expect, it, vi, beforeEach } from "vitest";
import { POST as webhook } from "@/app/api/webhooks/fulfilment/route";
import { GET as cron } from "@/app/api/cron/sync-stale-shipments/route";
import { POST as shipment } from "@/app/api/admin/oms/orders/[id]/shipment/shiprocket/route";
const m = vi.hoisted(() => ({
  sync: vi.fn(),
  lookup: vi.fn(),
  admin: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("@/lib/shiprocket/oms-tracking", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../oms-tracking")>()),
  syncCustomAwb: m.sync,
  lookupTracking: m.lookup,
}));
vi.mock("@/lib/shiprocket/client", () => ({ trackShipment: vi.fn() }));
vi.mock("@/lib/shiprocket/tracking-sync", () => ({
  findStaleShipmentOrders: vi.fn(),
  syncOrderTracking: vi.fn(),
}));
vi.mock("@/lib/admin/request", () => ({ requireAdminRequest: m.admin }));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null }) }),
      }),
    }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      is: () => chain,
      not: () => chain,
      lt: () => chain,
      order: () => chain,
      limit: m.limit,
    };
    return { from: () => chain };
  },
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ SHIPROCKET_WEBHOOK_SECRET: "sample" }),
}));
beforeEach(() => {
  vi.resetAllMocks();
  m.sync.mockResolvedValue({ status: "In Transit" });
});
const awb = "SF123456SRF";
const request = (body: object, headers: Record<string, string> = {}) =>
  new Request("https://example.org", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
it("blocks untrusted updates and preserves alphanumeric AWBs", async () => {
  expect((await webhook(request({ awb }))).status).toBe(401);
  expect(m.sync).not.toHaveBeenCalled();
  expect(
    (
      await webhook(
        request(
          { awb: awb.toLowerCase(), current_status: "DELIVERED" },
          { "x-api-key": "sample" },
        ),
      )
    ).status,
  ).toBe(200);
  expect(m.sync).toHaveBeenCalledWith(awb);
});
it("keeps preview read only and links only with an admin", async () => {
  const ctx = { params: Promise.resolve({ id: "order" }) };
  m.admin
    .mockResolvedValueOnce({ response: new Response(null, { status: 403 }) })
    .mockResolvedValue({ user: { id: "actor" } });
  expect((await shipment(request({ awb, action: "link" }), ctx)).status).toBe(
    403,
  );
  m.lookup.mockResolvedValue({ awb });
  await shipment(request({ awb, action: "preview" }), ctx);
  expect(m.lookup).toHaveBeenCalledWith(awb);
  expect(m.sync).not.toHaveBeenCalled();
  await shipment(request({ awb, action: "link" }), ctx);
  expect(m.sync).toHaveBeenCalledWith(awb, "order", "actor");
  await shipment(request({ awb, action: "refresh" }), ctx);
  expect(m.sync).toHaveBeenLastCalledWith(awb, "order");
});
it("requires the cron secret and syncs linked orders", async () => {
  vi.stubEnv("CRON_SECRET", "sample");
  try {
    const url = "https://example.org/?scope=custom";
    expect((await cron(new Request(url))).status).toBe(401);
    m.limit.mockResolvedValue({
      data: [{ awb_number: awb, order_id: "order" }],
    });
    const res = await cron(
      new Request(url, { headers: { authorization: "Bearer sample" } }),
    );
    expect(await res.json()).toMatchObject({ checked: 1, failed: 0 });
    expect(m.sync).toHaveBeenCalledWith(awb, "order");
  } finally {
    vi.unstubAllEnvs();
  }
});
