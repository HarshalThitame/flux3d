import { recoverStudioPayment } from "../finalize-cart";
import type { PaymentAttemptRecord } from "@/lib/payments/types";
import { beforeEach, it, expect, vi } from "vitest";
import { verifyCartPaymentAndCreateOrder as verify } from "@/app/cart/delivery/actions";
const m = vi.hoisted(() => ({
  capture: vi.fn(),
  fetch: vi.fn(),
  sign: vi.fn(),
  db: vi.fn(),
  mark: vi.fn(),
  filter: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/auth/server", () => ({
  requireUser: () => ({ user: { id: "owner" } }),
}));
vi.mock("@/lib/payments/studio-attempt", () => ({
  confirmStudioAttempt: vi.fn(),
}));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({ from: m.db }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => ({}),
}));
vi.mock("@/lib/quote/capture", () => ({
  getQuoteCapture: m.capture,
  markQuoteCapturePaid: m.mark,
}));
vi.mock("@/lib/payments/razorpay", () => ({
  getRazorpayConfig: () => ({
    environment: "test",
    keyId: "rzp_test_fixture",
    paymentsEnabled: true,
  }),
  verifyRazorpayCheckoutSignature: m.sign,
  fetchRazorpayPayment: m.fetch,
}));
vi.mock("@/lib/email/triggers", () => ({}));
vi.mock("@/lib/payments/email-triggers", () => ({}));
vi.mock("@/lib/whatsapp/notifications", () => ({}));
vi.mock("@/lib/quote/checkout", () => ({}));
const params = {
  reference: "ref",
  razorpayOrderId: "gateway",
  razorpayPaymentId: "payment",
  razorpaySignature: "signature",
};
const id = "12345678-0000-4000-8000-123456789012";
const payment = {
  id: "payment",
  currency: "INR",
  amount: 50001,
  status: "captured",
  order_id: "gateway",
};
const capture = {
  reference: "ref",
  userId: "owner",
  status: "pending",
  amountPaise: 50001,
  currency: "INR",
  razorpayOrderId: "gateway",
  pricingData: {
    items: [
      { quoteVersionId: id, settlement: { total: 50001 }, totalPrice: 500.01 },
    ],
  },
};
beforeEach(() => {
  vi.resetAllMocks();
  m.capture.mockResolvedValue(capture);
  m.fetch.mockResolvedValue(payment);
  m.sign.mockReturnValue(true);
  m.update.mockReturnThis();
  m.filter.mockReturnThis();
  m.db.mockImplementation((table: string) => ({
    update: m.update,
    eq() {
      return this;
    },
    select() {
      return this;
    },
    in: m.filter,
    data:
      table === "orders"
        ? [
            {
              id: "order",
              serial_number: 1,
              created_at: "2026-12-01",
              quote_version_id: id,
            },
          ]
        : [{ id, status: "approved" }],
    single: () => ({ data: { id } }),
    maybeSingle: () => ({ data: { id: "attempt" } }),
  }));
});
it.each([
  { currency: "USD" },
  { amount: 50000 },
  { id: "other" },
  { status: "authorized" },
  { order_id: "other" },
])("blocks mismatched or uncaptured payment %j", async (patch) => {
  m.fetch.mockResolvedValue({ ...payment, ...patch });
  await expect(verify(params)).rejects.toThrow();
  expect(m.db).not.toHaveBeenCalled();
});
it("rejects invalid signatures before provider lookup", async () => {
  m.sign.mockReturnValue(false);
  await expect(verify(params)).rejects.toThrow(/signature/);
  expect(m.fetch).not.toHaveBeenCalled();
});
it("repairs an interrupted acceptance without inserting another order", async () => {
  await expect(verify(params)).resolves.toMatchObject({
    orderId: "order",
    itemCount: 1,
  });
  expect(m.update).toHaveBeenCalledWith(
    expect.objectContaining({ order_id: "order", status: "accepted" }),
  );
  expect(m.filter).toHaveBeenCalledWith("payload->>quoteVersionId", [id]);
  expect(m.mark).toHaveBeenCalledTimes(1);
});

const attempt = {
  id: "att",
  provider: "razorpay",
  customer_id: "owner",
  internal_order_id: "QCAP-test",
  internal_order_type: "custom_quote",
  metadata: { studio_checkout: true },
  provider_order_id: "gateway",
  status: "paid",
  payment_purpose: "custom_quote_full_payment",
  provider_payment_id: "payment",
  amount_paise: 50001,
  currency: "INR",
  attempt_number: 1,
  idempotency_key: "attempt",
  receipt: null,
  failure_code: null,
  failure_description: null,
  payment_method: null,
  captured_at: null,
  failed_at: null,
  created_at: "",
  updated_at: "",
} satisfies PaymentAttemptRecord;
it("reconciles a paid webhook without requiring a browser signature", async () => {
  m.capture.mockResolvedValue({
    ...capture,
    reference: "QCAP-test",
    paymentAttemptId: "att",
  });
  await expect(
    recoverStudioPayment(attempt, "gateway", "payment"),
  ).resolves.toMatchObject({ orderId: "order" });
  expect(m.sign).not.toHaveBeenCalled();
  expect(m.fetch).toHaveBeenCalledWith("payment");
});
it.each([
  { metadata: {} },
  { customer_id: null },
  { provider_payment_id: "other" },
  { provider_order_id: "other" },
  { internal_order_type: "shop_order" },
])("refuses stale or unrelated attempts %j", async (patch) => {
  await expect(
    recoverStudioPayment(
      { ...attempt, ...patch } as PaymentAttemptRecord,
      "gateway",
      "payment",
    ),
  ).rejects.toThrow();
  expect(m.fetch).not.toHaveBeenCalled();
});
it.each([
  { paymentAttemptId: "wrong" },
  { userId: "wrong" },
  { pricingData: { items: [] } },
  {
    pricingData: { items: [{ quoteVersionId: id, settlement: { total: 42 } }] },
  },
])("fails closed when the stored capture changes %j", async (patch) => {
  m.capture.mockResolvedValue({
    ...capture,
    reference: "QCAP-test",
    paymentAttemptId: "att",
    ...patch,
  });
  await expect(
    recoverStudioPayment(attempt, "gateway", "payment"),
  ).rejects.toThrow();
  expect(m.update).not.toHaveBeenCalled();
});
