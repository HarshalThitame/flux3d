import { expect, it } from "vitest";
import {
  paymentIds,
  preparePayments,
  type PaymentPreview,
} from "@/components/admin/oms/paymentBatch";
const row: PaymentPreview = {
  id: "pay_A",
  method: "upi",
  match: "order",
  amountPaise: 32200,
  due: 531,
  orderNumber: "A",
  last4: "1234",
  date: "2026-01-01",
};
it("parses pasted IDs and rejects duplicates before fetching", () => {
  expect(paymentIds(" pay_A, pay_B\npay_C ")).toEqual([
    "pay_A",
    "pay_B",
    "pay_C",
  ]);
  expect(() => paymentIds("pay_A, pay_A")).toThrow(/Duplicate/);
  expect(() => paymentIds("pay_A order_B")).toThrow(/valid/);
});
it("uses the outstanding balance before each confirmation", () => {
  const result = preparePayments([
    row,
    { ...row, id: "pay_B", amountPaise: 20900 },
  ]);
  expect(result.payments.map((p) => p.due)).toEqual([531, 209]);
  expect(result.total).toBe(531);
  expect(result.remaining).toBe(0);
  expect(preparePayments([{ ...row, amountPaise: 32201 }]).remaining).toBe(
    208.99,
  );
});
it("blocks combined overpayment and stale previews", () => {
  expect(() => preparePayments([row, { ...row, id: "pay_B" }])).toThrow(
    /exceed/,
  );
  expect(() =>
    preparePayments([row, { ...row, id: "pay_B", due: 209 }]),
  ).toThrow(/changed/);
});
