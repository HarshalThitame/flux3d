import { beforeEach, expect, it, vi } from "vitest";
import { confirmStudioAttempt } from "../studio-attempt";

const mock = vi.hoisted(() => ({
  eq: vi.fn().mockReturnThis(),
  single: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({ from: () => ({ select: () => mock }) }),
}));
vi.mock("../state", () => ({ tryUpdatePaymentAttemptStatus: mock.update }));

const input = {
  reference: "QCAP-test",
  owner: "buyer",
  orderId: "order_test",
  paymentId: "pay_test",
  amountPaise: 14869,
};
const row = (status: string, payment: string | null = null) => ({
  data: { id: "attempt", status, provider_payment_id: payment },
});
beforeEach(() => {
  mock.eq.mockClear();
  mock.single.mockReset();
  mock.update.mockReset();
});

it("binds the captured payment to the original checkout", async () => {
  mock.single.mockResolvedValue(row("pending"));
  mock.update.mockResolvedValue({ id: "attempt" });
  expect(await confirmStudioAttempt(input)).toBe("attempt");
  expect(Object.fromEntries(mock.eq.mock.calls)).toEqual({
    provider: "razorpay",
    internal_order_type: "custom_quote",
    internal_order_id: input.reference,
    customer_id: input.owner,
    provider_order_id: input.orderId,
    amount_paise: 14869,
    currency: "INR",
  });
  expect(mock.update).toHaveBeenCalledWith(
    "attempt",
    "pending",
    "paid",
    expect.objectContaining({ provider_payment_id: input.paymentId }),
    expect.objectContaining({ actorId: input.owner }),
  );
});

it("rechecks a simultaneous webhook without recording a second transition", async () => {
  mock.single
    .mockResolvedValueOnce(row("authorized"))
    .mockResolvedValue(row("paid", input.paymentId));
  mock.update.mockResolvedValue(null);
  await confirmStudioAttempt(input);
  await confirmStudioAttempt(input);
  expect(mock.update).toHaveBeenCalledTimes(1);
});

it.each([row("paid", "pay_other"), row("refunded"), { data: null }])(
  "rejects incompatible attempts",
  async (result) => {
    mock.single.mockResolvedValue(result);
    await expect(confirmStudioAttempt(input)).rejects.toThrow();
    expect(mock.update).not.toHaveBeenCalled();
  },
);
