import { expect, it, vi } from "vitest";
import { notifyPaymentCaptured } from "../email-triggers";

const mocks = vi.hoisted(() => ({
  receipt: vi.fn(),
  buyer: vi.fn(),
  admin: vi.fn(),
  from: vi.fn(),
}));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({ from: mocks.from }),
}));
vi.mock("@/lib/email/triggers", () => ({
  sendPaymentReceipt: mocks.receipt,
  sendOrderPlacedAdmin: mocks.admin,
  sendOrderPlacedCustomer: mocks.buyer,
}));
vi.mock("@/lib/shop/guest-access", () => ({}));
it("uses one receipt for all Studio plates and leaves confirmations to the cart", async () => {
  const rows = [14869, 3201].map((total, i) => ({
    id: "item" + i,
    group_id: "group",
    user_id: "owner",
    created_at: "2026-12-18",
    order_number: "FLX-2026-001",
    quantity: i ? 1 : 2,
    total_price: i ? 32.01 : 49.69,
    delivery_charge: i ? 0 : 99,
    grand_total: total / 100,
    file_url: "buyer/studio-locked/test.stl",
    quote_audit_snapshot: {
      pricing: {
        fileName: "Plate " + i,
        settlement: { total, cgst: 50, sgst: 50, igst: 0 },
      },
    },
  }));
  mocks.from.mockImplementation((table: string) => ({
    select() {
      return this;
    },
    eq() {
      return this;
    },
    in() {
      return this;
    },
    limit() {
      return { data: [] };
    },
    data: rows,
    maybeSingle: () => ({
      data:
        table === "profiles"
          ? { email: "buyer@example.invalid", full_name: "Test" }
          : table === "quote_captures"
            ? { order_id: "item0" }
            : rows[0],
    }),
  }));
  await notifyPaymentCaptured({
    id: "test",
    receiptOnly: true,
    customer_id: "owner",
    internal_order_type: "custom_quote",
    internal_order_id: "QCAP-test",
    amount_paise: 18070,
    payment_method: "upi",
  });
  expect(mocks.receipt).toHaveBeenCalledTimes(1);
  const call = mocks.receipt.mock.calls[0];
  expect(call[6][0]).toMatchObject({
    name: "Plate 0",
    quantity: 2,
    totalPrice: "₹49.69",
  });
  expect(call[7]).toMatchObject({
    subtotal: "₹79.70",
    shipping: "₹99.00",
    tax: "₹2.00",
    grandTotal: "₹180.70",
  });
  expect(mocks.buyer).not.toHaveBeenCalled();
  expect(mocks.admin).not.toHaveBeenCalled();
});
