import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/admin/oms/orders/[id]/payments/route";
const mock = vi.hoisted(() => ({
  auth: vi.fn(),
  payment: vi.fn(),
  order: vi.fn(),
  config: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/admin/request", () => ({ requireAdminRequest: mock.auth }));
vi.mock("@/lib/admin/server", () => ({ requireAdminUser: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc: mock.rpc }),
}));
vi.mock("@/lib/payments/razorpay", () => ({
  getRazorpayConfig: mock.config,
  fetchRazorpayPayment: mock.payment,
  fetchRazorpayOrder: mock.order,
}));
const id = "d5b14769-546f-41fa-88f9-075b042a91fc";
const payment = {
  id: "pay_Ab12",
  currency: "INR",
  amount: 25525,
  created_at: 1700000000,
  status: "captured",
  captured: true,
  amount_refunded: 0,
  method: "upi",
  contact: "+919876543210",
  order_id: "order_X",
};
const body = {
  paymentMethod: "razorpay",
  referenceId: payment.id,
  action: "preview",
};
async function post(input: object = body) {
  return POST(
    new NextRequest("https://example.com", {
      method: "POST",
      body: JSON.stringify(input),
    }),
    { params: Promise.resolve({ id }) },
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  mock.auth.mockResolvedValue({ user: { id: "actor" } });
  mock.config.mockReturnValue({
    paymentsEnabled: true,
    keyId: "rzp_live_fixture",
    environment: "live",
  });
  mock.payment.mockResolvedValue(payment);
  mock.order.mockResolvedValue({ id: "order_X", notes: { order_id: id } });
  mock.rpc.mockResolvedValue({
    data: { match: "order", orderNumber: "OMS1", due: 500 },
  });
});
it("previews without writing and rechecks at confirmation using provider amount and date", async () => {
  const { preview } = await (await post()).json();
  expect(preview).toMatchObject({ last4: "3210", amountPaise: 25525 });
  expect(JSON.stringify(preview)).not.toContain("9876543210");
  expect(mock.rpc).toHaveBeenCalledWith(
    "oms_payment_entry",
    expect.objectContaining({ p_preview: true }),
  );
  const confirm = {
    ...body,
    action: "confirm",
    confirmation: preview,
    amount: 1,
    transactionDate: "2000-01-01",
  };
  expect((await post(confirm)).status).toBe(201);
  expect(mock.rpc).toHaveBeenLastCalledWith(
    "oms_payment_entry",
    expect.objectContaining({
      p_actor: "actor",
      p_preview: false,
      p_amount: 255.25,
      p_date: new Date(1700000000000).toISOString(),
    }),
  );
  mock.payment.mockResolvedValue({ ...payment, amount_refunded: 10 });
  expect((await post(confirm)).status).toBe(422);
  expect(mock.rpc).toHaveBeenCalledTimes(2);
});
it.each([
  { currency: "USD" },
  { status: "failed" },
  { captured: false },
  { amount_refunded: 1 },
  { status: "refunded" },
  { id: "pay_other" },
  { refund_status: "partial" },
  { amount: 0 },
])("rejects invalid payment %j", async (patch) => {
  mock.payment.mockResolvedValue({ ...payment, ...patch });
  expect((await post()).status).toBe(422);
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("previews conflicting references for manual review, then sends the confirmed target", async () => {
  mock.order.mockResolvedValue({
    id: "order_X",
    notes: { order_id: "elsewhere", order_number: "OTHER" },
  });
  mock.rpc.mockResolvedValue({
    data: { match: "manual", orderNumber: "OMS1", due: 500 },
  });
  const { preview } = await (await post()).json();
  expect(preview.match).toBe("manual");
  expect(mock.rpc).toHaveBeenCalledWith(
    "oms_payment_entry",
    expect.objectContaining({
      p_preview: true,
      p_verified: expect.objectContaining({
        allowManual: true,
        conflict: true,
      }),
    }),
  );
  expect(
    (await post({ ...body, action: "confirm", confirmation: preview })).status,
  ).toBe(201);
  expect(mock.rpc).toHaveBeenLastCalledWith(
    "oms_payment_entry",
    expect.objectContaining({
      p_preview: false,
      p_verified: expect.objectContaining({
        confirmedMatch: "manual",
        confirmedOrderNumber: "OMS1",
        orderNumber: "OTHER",
      }),
    }),
  );
});
it("allows a phone mismatch to reach manual preview", async () => {
  mock.order.mockResolvedValue({ id: "order_X" });
  mock.payment.mockResolvedValue({ ...payment, contact: null });
  mock.rpc.mockResolvedValue({
    data: { match: "manual", orderNumber: "OMS1", due: 500 },
  });
  expect(await (await post()).json()).toMatchObject({
    preview: { match: "manual", amountPaise: 25525 },
  });
});
it("requires confirmation and blocks manual reference bypass", async () => {
  expect((await post({ ...body, action: "confirm" })).status).toBe(409);
  expect(
    (await post({ paymentMethod: "upi", referenceId: " pay_ABC ", amount: 5 }))
      .status,
  ).toBe(400);
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("rejects unauthorized requests and sandbox credentials", async () => {
  mock.auth.mockResolvedValueOnce({
    response: new Response(null, { status: 403 }),
  });
  expect((await post()).status).toBe(403);
  mock.config.mockReturnValue({
    paymentsEnabled: true,
    environment: "test",
    keyId: "rzp_test_123",
  });
  expect((await post()).status).toBe(503);
  expect(mock.payment).not.toHaveBeenCalled();
});
it("reports duplicate conflicts without leaking provider errors", async () => {
  mock.rpc.mockResolvedValue({ error: { code: "23505" } });
  expect((await post()).status).toBe(409);
  mock.payment.mockRejectedValue(new Error("secret"));
  const response = await post();
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain("secret");
});
it("supports ordinary manual payments without calling Razorpay", async () => {
  expect((await post({ paymentMethod: "cash", amount: "100.00" })).status).toBe(
    201,
  );
  expect(mock.payment).not.toHaveBeenCalled();
});
