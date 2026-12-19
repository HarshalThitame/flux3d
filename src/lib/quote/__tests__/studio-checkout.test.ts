import { createHash } from "node:crypto";
import { manifestDigest } from "../studio-sources";
const stl = "solid part\nendsolid part";
const originals = [
  {
    name: "part.stl",
    size: stl.length,
    digest: createHash("sha256").update(stl).digest("hex"),
  },
];
import { describe, expect, it, vi, beforeEach } from "vitest";
import { defaults } from "../studio-pricing";
import {
  prepareAuthoritativeCartPayment,
  previewCartAmounts,
} from "../checkout";
import { verifyCartPaymentAndCreateOrder } from "@/app/cart/delivery/actions";
import { productionForOrders } from "@/lib/admin/studio-production";
import { POST } from "@/app/api/quote/studio/pricing/route";

const mocks = vi.hoisted(() => ({
  mode: "test",
  owner: vi.fn(),
  sendOrderPlacedAdmin: vi.fn().mockResolvedValue(undefined),
  sendOrderPlacedCustomer: vi.fn().mockResolvedValue(undefined),
  notifyWhatsAppOrderConfirmed: vi.fn().mockResolvedValue(undefined),
  notifyPaymentCaptured: vi.fn().mockResolvedValue(undefined),
  db: vi.fn(),
  lookup: vi.fn(),
  paid: vi.fn(),
  payment: vi.fn(),
  info: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
  rpc: vi.fn(),
  production: vi.fn(),
  result: vi.fn(),
  shipping: vi.fn(),
  capture: vi.fn(),
  gateway: vi.fn(),
  settings: vi.fn(),
}));
vi.mock("@/lib/payments/studio-attempt", () => ({
  confirmStudioAttempt: vi.fn(),
}));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({
    from: mocks.db,
    rpc: mocks.rpc,
    storage: {
      from: () => ({
        info: mocks.info,
        upload: mocks.upload,
        download: mocks.download,
        createSignedUploadUrl: () => ({
          data: { signedUrl: "https://example.org/upload" },
        }),
      }),
    },
  }),
  isCurrentUserAdmin: () => true,
}));
vi.mock("../studio-access", () => ({
  studioOwner: mocks.owner,
  guestOwner: () => "guest:session",
}));
vi.mock("../studio-relay.mjs", () => ({
  relay: () => ({
    verify: (id: string) => (id === "foreign" ? null : id),
    result: mocks.result,
    production: mocks.production,
  }),
}));
vi.mock("@/lib/rate-limit", () => ({
  rateLimitCheck: () => ({ success: true }),
}));
vi.mock("@/lib/public-materials", () => ({
  getPublicQuoteMaterials: () => [
    {
      id: "pla",
      name: "PLA",
      machineRate: 40,
      difficultyFactor: 1.1,
      pricePerGram: 3.4,
      colors: [{ name: "White" }],
    },
  ],
}));
vi.mock("../studio-settings", () => ({ studioSettings: mocks.settings }));
vi.mock("@/lib/settings", () => ({
  getSettings: () => ({
    deliveryChargeThreshold: 500,
    defaultDeliveryCharge: 99,
  }),
}));
vi.mock("@/lib/shop/shipping", () => ({
  calculateShippingFromRules: mocks.shipping,
}));
vi.mock("../capture", () => ({
  createQuoteCapture: mocks.capture,
  getQuoteCapture: mocks.lookup,
  markQuoteCapturePaid: mocks.paid,
}));
vi.mock("@/lib/auth/server", () => ({
  requireUser: () => ({
    user: { id: "owner" },
    profile: { email: "sample@example.invalid", name: "Sample" },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => ({
    from: (table: string) => {
      if (table === "orders")
        throw Error("Paid orders require server credentials");
      return mocks.db(table);
    },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../audit", () => ({ logQuoteEvent: vi.fn() }));
vi.mock("@/lib/email/triggers", () => ({
  sendOrderPlacedAdmin: mocks.sendOrderPlacedAdmin,
  sendOrderPlacedCustomer: mocks.sendOrderPlacedCustomer,
}));
vi.mock("@/lib/whatsapp/notifications", () => ({
  notifyWhatsAppOrderConfirmed: mocks.notifyWhatsAppOrderConfirmed,
}));
vi.mock("@/lib/payments/email-triggers", () => ({
  notifyPaymentCaptured: mocks.notifyPaymentCaptured,
}));
vi.mock("@/lib/tracking/featureTracker", () => ({
  trackFeatureUsage: async () => {},
}));
vi.mock("@/lib/meta/conversions-api", () => ({
  sendCapiEvents: async () => {},
  buildPurchaseEvent: () => ({}),
}));
vi.mock("@/lib/payments/razorpay", () => ({
  getRazorpayConfig: () => ({
    environment: mocks.mode,
    keyId: "rzp_" + mocks.mode + "_fixture",
    paymentsEnabled: true,
  }),
  verifyRazorpayCheckoutSignature: () => true,
  fetchRazorpayPayment: mocks.payment,
  getPublicRazorpayKeyId: () => "test",
  makeReceipt: () => "test",
  createRazorpayOrder: mocks.gateway,
}));
vi.mock("@/lib/payments/repository", () => ({
  insertPaymentAuditLog: vi.fn(),
  upsertPaymentAttempt: () => ({ id: "test" }),
}));
vi.mock("@/lib/payments/state", () => ({
  updatePaymentAttemptStatus: vi.fn(),
}));

const config = {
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
    { minCartValue: 5000, discountPercent: 5 },
    { minCartValue: 10000, discountPercent: 10 },
  ],
  gst_enabled: false,
  gst_inclusive_pricing: true,
  cgst_percent: 0,
  sgst_percent: 0,
  state: "Maharashtra",
  delivery_charge_threshold: 500,
  default_delivery_charge: 99,
};
const ctx = { userId: "owner", email: "test@example.com" };
const address = {
  fullName: "Sample User",
  phone: "9000000000",
  addressLine1: "Example Road",
  city: "Pune",
  state: "Maharashtra",
  pincode: "411001",
};
const call = (patch: Record<string, unknown> = {}) =>
  POST(
    new Request("https://test.local/api/quote/studio/pricing", {
      method: "POST",
      headers: {
        Origin: "https://test.local",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        receipts: ["one", "two"],
        color: "White",
        quantity: 5,
        finish: "none",
        originals: [originals, originals],
        ...patch,
      }),
    }),
  );
beforeEach(() => {
  mocks.mode = "test";
  vi.clearAllMocks();
  mocks.owner.mockReturnValue("owner");
  vi.stubEnv("FLUX_STUDIO_KEY", "a".repeat(64));
  mocks.result.mockResolvedValue({
    state: "ready",
    production: {
      digest: "hash",
      settings: {
        materialId: "pla",
        sourceDigest: manifestDigest(originals),
        quotedRate: "3.4",
        infill: "15",
        support: "off",
      },
    },
    result: {
      material: "PLA",
      printer: "A1",
      seconds: 18000,
      grams: 100,
      dimensions: [20, 20, 20],
      layer: 0.2,
    },
  });
  mocks.settings.mockResolvedValue({ settings: config });
  mocks.production.mockResolvedValue(Buffer.from("verified"));
  mocks.upload.mockResolvedValue({ error: null });
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.info.mockResolvedValue({ data: { size: stl.length } });
  mocks.download.mockResolvedValue({ data: new Blob([stl]) });
  mocks.shipping.mockResolvedValue({ available: true, chargePaise: 0 });
  mocks.gateway.mockResolvedValue({ id: "test" });
  mocks.capture.mockResolvedValue({ id: "capture", reference: "test" });
});
async function cart() {
  const preview = await (await call()).json();
  expect(preview).toMatchObject({
    subtotal: 577800,
    discount: 28890,
    total: 548910,
  });
  expect(JSON.stringify(preview)).not.toMatch(
    /margin|overhead|machinePaise|studio_options/,
  );
  expect(mocks.production).not.toHaveBeenCalled();
  const staged = await call({ commit: preview.key, prepareUploads: true });
  expect((await staged.json()).uploads).toHaveLength(2);
  expect(mocks.rpc).not.toHaveBeenCalled();
  const add = await call({ commit: preview.key });
  expect(add.status).toBe(200);
  const rows = mocks.rpc.mock.calls[0][1].plates.map(
    ({ version }: { version: Record<string, unknown> }) => ({
      ...version,
      status: "approved",
      currency: "INR",
    }),
  );
  mocks.db.mockImplementation((table: string) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      in: () => ({ data: rows }),
      update: () => chain,
      lt: () => ({}),
      maybeSingle: () => ({
        data:
          table === "coupons"
            ? {
                is_active: true,
                discount_type: "fixed_amount",
                discount_value: 100,
              }
            : null,
      }),
    };
    return chain;
  });
  return { ...address, quoteVersionIds: rows.map((r: { id: string }) => r.id) };
}
describe("Studio project to payment", () => {
  it("rejects client prices, duplicate or foreign receipts and stale approvals", async () => {
    expect((await call({ total: 1 })).status).toBe(400);
    expect((await call({ receipts: ["one", "one"] })).status).toBe(400);
    expect((await call({ receipts: ["foreign"] })).status).toBe(409);
    expect((await call({ commit: "b".repeat(64) })).status).toBe(409);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rejects replaced originals and mismatched manifests", async () => {
    const { key } = await (await call()).json();
    expect((await call({ commit: key, originals: [originals] })).status).toBe(
      400,
    );
    expect(
      (
        await call({
          commit: key,
          originals: [originals, [{ ...originals[0], name: "other.stl" }]],
        })
      ).status,
    ).toBe(409);
    mocks.download.mockResolvedValueOnce({
      data: new Blob([stl.replace("part", "xxxx")]),
    });
    expect((await call({ commit: key })).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("applies bulk once across plates, then coupon, and reconciles saved lines and payment", async () => {
    const input = { ...(await cart()), couponCode: "SAVE" };
    const q = await previewCartAmounts(ctx, input);
    expect(q.amountPaise).toBe(538910);
    const pay = await prepareAuthoritativeCartPayment(ctx, {
      ...input,
      expectedPaise: q.amountPaise,
    });
    expect(pay.session.amount).toBe(538910);
    const lines = mocks.capture.mock.calls[0][0].pricingData.items;
    expect(lines[0].settlement.total + lines[1].settlement.total).toBe(
      pay.session.amount,
    );
    expect(lines[0].marginAmount).toBe(0);
    expect(mocks.gateway).toHaveBeenCalledWith(
      expect.objectContaining({ amountPaise: 538910 }),
    );
  });
  it("blocks a changed total, absent file or restricted pincode before payment", async () => {
    const input = await cart();
    await expect(
      prepareAuthoritativeCartPayment(ctx, { ...input, expectedPaise: 1 }),
    ).rejects.toThrow(/changed/);
    mocks.info.mockResolvedValue({ data: null });
    await expect(
      prepareAuthoritativeCartPayment(ctx, { ...input, expectedPaise: 548910 }),
    ).rejects.toThrow(/uploaded model/);
    mocks.shipping.mockResolvedValue({
      available: false,
      reason: "Restricted",
    });
    await expect(previewCartAmounts(ctx, input)).rejects.toThrow("Restricted");
    expect(mocks.gateway).not.toHaveBeenCalled();
  });
});

it.each(["live", "test"])(
  "converts two plates and replays without another charge in mocked %s mode",
  async (mode) => {
    mocks.mode = mode;
    const input = await cart();
    const q = await previewCartAmounts(ctx, input);
    await prepareAuthoritativeCartPayment(ctx, {
      ...input,
      expectedPaise: q.amountPaise,
    });
    const captured = {
      ...mocks.capture.mock.calls[0][0],
      status: "pending",
      createdAt: new Date().toISOString(),
      currency: "INR",
      reference: "test",
      razorpayOrderId: "gateway",
    };
    mocks.lookup.mockResolvedValue(captured);
    mocks.payment.mockResolvedValue({
      order_id: "gateway",
      id: "pay",
      amount: q.amountPaise,
      currency: "INR",
      status: "captured",
    });
    type Row = Record<string, unknown>;
    const quotes: Row[] = mocks.rpc.mock.calls[0][1].plates.map(
      ({ version }: { version: Row }) => ({ ...version, status: "approved" }),
    );
    const orders: Row[] = [];
    const saved: Row[] = [];
    mocks.db.mockImplementation((table: string) => {
      let rows =
        table === "quote_versions" ? quotes : table === "orders" ? orders : [];
      let patch: Row | undefined;
      const chain = {
        select() {
          return this;
        },
        get data() {
          return rows;
        },
        eq(k: string, v: unknown) {
          if (k !== "user_id" && !k.includes("->"))
            rows = rows.filter((row) => row[k] === v);
          return this;
        },
        is(k: string, v: unknown) {
          return this.eq(k, v);
        },
        in(k: string, ids: string[]) {
          rows = rows.filter((row) => ids.includes(String(row[k])));
          return this;
        },
        update(v: Row) {
          patch = v;
          return this;
        },
        maybeSingle: () => ({ data: null }),
        single() {
          if (rows.length !== 1) throw Error("single");
          Object.assign(rows[0], patch);
          return { data: rows[0] };
        },
        upsert: vi.fn(),
        insert(data: Row[] | Row) {
          if (table === "orders" && Array.isArray(data)) {
            data.forEach((row, i) =>
              orders.push({
                ...row,
                id: "order" + i,
                serial_number: i + 1,
                created_at: new Date().toISOString(),
              }),
            );
            rows = orders;
          }
          if (table === "addresses" && !Array.isArray(data)) saved.push(data);
          return this;
        },
      };
      return chain;
    });
    const verify = () =>
      verifyCartPaymentAndCreateOrder({
        reference: "test",
        razorpayOrderId: "gateway",
        razorpayPaymentId: "pay",
        razorpaySignature: "mock",
      });
    const result = await verify();
    expect(result).toMatchObject({ itemCount: 2, orderId: "order0" });
    expect(saved[0].pincode).toBe(address.pincode);
    expect(orders[0].group_id).toBeTruthy();
    expect(orders[1].group_id).toBe(orders[0].group_id);
    expect(orders.filter((o) => o.provider_order_id)).toHaveLength(1);
    expect(orders.filter((o) => o.provider_payment_id)).toHaveLength(1);
    expect(orders.reduce((n, o) => n + Number(o.payment_amount_paise), 0)).toBe(
      q.amountPaise,
    );
    expect(
      orders.reduce((n, o) => n + Math.round(Number(o.grand_total) * 100), 0),
    ).toBe(q.amountPaise);
    const admin = await productionForOrders(["order0", "order1"], "owner");
    for (const row of Object.values(admin))
      expect(row.files).toEqual(originals);
    expect(Object.keys(admin)).toHaveLength(2);
    captured.status = "paid";
    expect(await verify()).toEqual(result);
    expect(orders).toHaveLength(2);
    if (mode === "test") {
      expect(orders.every((order) => order.studio_test)).toBe(true);
      expect(result.orderNumber).toMatch(/^TEST-/);
      expect(mocks.sendOrderPlacedAdmin).not.toHaveBeenCalled();
      expect(mocks.sendOrderPlacedCustomer).not.toHaveBeenCalled();
      expect(mocks.notifyWhatsAppOrderConfirmed).not.toHaveBeenCalled();
      expect(mocks.notifyPaymentCaptured).not.toHaveBeenCalled();
      expect(mocks.gateway).toHaveBeenCalledTimes(1);
      return;
    }
    expect(mocks.sendOrderPlacedAdmin).toHaveBeenCalledTimes(1);
    expect(mocks.sendOrderPlacedCustomer).toHaveBeenCalledTimes(1);
    expect(mocks.notifyWhatsAppOrderConfirmed).toHaveBeenCalledTimes(1);
    expect(mocks.notifyPaymentCaptured).toHaveBeenCalledTimes(1);
    expect(mocks.notifyPaymentCaptured).toHaveBeenCalledWith(
      expect.objectContaining({
        receiptOnly: true,
        amount_paise: q.amountPaise,
      }),
    );
    expect(mocks.gateway).toHaveBeenCalledTimes(1);
  },
);

it("keeps guest projects private and saves multiple plates only when enabled", async () => {
  mocks.owner.mockReturnValue(null);
  vi.stubEnv("FLUX_STUDIO_GUEST_CART", "0");
  const preview = await (await call()).json();
  expect(preview.guest).toBe(true);
  expect((await call({ commit: preview.key })).status).toBe(403);
  expect(mocks.rpc).not.toHaveBeenCalled();
  vi.stubEnv("FLUX_STUDIO_GUEST_CART", "1");
  const commit = await call({ commit: preview.key });
  expect(commit.status).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledWith("save_guest_project", {
    owner_id: "session",
    plates: expect.any(Array),
  });
  const { plates } = mocks.rpc.mock.calls[0][1];
  expect(plates).toHaveLength(2);
  for (const { version } of plates) {
    expect(version.model_metadata.storagePath).toBe(
      `session/studio-locked/${version.id}.stl`,
    );
  }
  expect(JSON.stringify(await commit.json())).not.toMatch(
    /snapshot|storagePath|margin/,
  );
  vi.unstubAllEnvs();
});
