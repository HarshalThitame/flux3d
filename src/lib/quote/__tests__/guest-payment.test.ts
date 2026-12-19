import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  finishGuestPayment,
  reconcileGuestPayment,
  trackingSecret,
  trackedPurchase,
} from "../guest-payment";
const m = vi.hoisted(() => ({
  fetch: vi.fn(),
  list: vi.fn(),
  read: vi.fn(),
  rpc: vi.fn(),
  verify: vi.fn(),
  tracking: vi.fn(),
}));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        not: () => query,
        single: m.read,
        maybeSingle: m.read,
      };
      return query;
    },
    rpc: m.rpc,
  }),
}));
vi.mock("@/lib/payments/studio-mode", () => ({ studioPaymentMode: m.verify }));
vi.mock("@/lib/payments/razorpay", () => ({
  fetchRazorpayPayment: m.fetch,
  fetchRazorpayOrderPayments: m.list,
}));
vi.mock("../guest-controls", () => ({
  guestControls: async () => ({ tracking: m.tracking() }),
}));
const id = "11111111-1111-4111-8111-111111111111";
const payment = {
  id: "pay_test",
  order_id: "order_test",
  currency: "INR",
  amount: 11161,
  status: "captured",
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("FLUX_STUDIO_TRACKING_KEY", "a".repeat(64));
  m.tracking.mockReturnValue(true);
  m.verify.mockReturnValue("test");
  m.read.mockResolvedValue({
    data: { id, provider_order: "order_test", mode: "test", amount: 11161 },
  });
  m.fetch.mockResolvedValue(payment);
  m.rpc.mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());
it("only permits the matching private tracking link", async () => {
  const token = trackingSecret(id);
  expect(
    await trackedPurchase(id, trackingSecret(id.replace("1", "2"))),
  ).toBeNull();
  expect(await trackedPurchase(id, "bad")).toBeNull();
  expect(m.read).not.toHaveBeenCalled();
  expect((await trackedPurchase(id, token))?.id).toBe(id);
  m.tracking.mockReturnValue(false);
  expect(await trackedPurchase(id, token)).toBeNull();
});
it.each([
  { id: "pay_other" },
  { order_id: "order_other" },
  { amount: 11160 },
  { currency: "USD" },
  { status: "authorized" },
  { status: "failed" },
])("rejects invalid capture %o", async (patch) => {
  m.fetch.mockResolvedValue({ ...payment, ...patch });
  await expect(
    finishGuestPayment(id, "order_test", "pay_test"),
  ).rejects.toThrow();
  expect(m.rpc).not.toHaveBeenCalled();
});
it("keeps provider modes separate", async () => {
  m.verify.mockReturnValue("live");
  await expect(
    finishGuestPayment(id, "order_test", "pay_test"),
  ).rejects.toThrow();
  expect(m.fetch).not.toHaveBeenCalled();
});
it("only submits verified amounts to the payment transaction", async () => {
  await finishGuestPayment(id, "order_test", "pay_test");
  expect(m.rpc).toHaveBeenCalledWith("finish_guest_purchase", {
    p_id: id,
    p_payment: "pay_test",
    p_order: "order_test",
    p_mode: "test",
    p_amount: 11161,
  });
});

it("recovers a missed callback by verifying the provider capture", async () => {
  m.list.mockResolvedValue({ count: 1, items: [payment] });
  expect(await reconcileGuestPayment(id, payment.order_id, "test")).toBe(
    "paid",
  );
  expect(m.fetch).toHaveBeenCalledWith(payment.id);
  expect(m.rpc).toHaveBeenCalledTimes(1);
});
it.each(["created", "authorized", "refunded"])(
  "holds retries for %s",
  async (status) => {
    m.list.mockResolvedValue({ count: 1, items: [{ ...payment, status }] });
    expect(await reconcileGuestPayment(id, payment.order_id, "test")).toBe(
      "pending",
    );
    expect(m.rpc).not.toHaveBeenCalled();
  },
);
it("allows a new attempt only on empty or failed history", async () => {
  for (const items of [[], [{ ...payment, status: "failed" }]]) {
    m.list.mockResolvedValue({ count: items.length, items });
    expect(await reconcileGuestPayment(id, payment.order_id, "test")).toBe(
      "retry",
    );
  }
  m.list.mockResolvedValue({ count: 1, items: [payment] });
  await expect(
    reconcileGuestPayment(id, "order_other", "test"),
  ).rejects.toThrow();
  expect(m.rpc).not.toHaveBeenCalled();
});
