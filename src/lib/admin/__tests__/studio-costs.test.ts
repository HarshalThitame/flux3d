import { expect, it } from "vitest";
import { costSummary, studioRevenue, costsSchema } from "../studio-costs";

const plate = {
  payment_status: "paid",
  payment_amount_paise: 18070,
  payment_refund_status: "none",
  payment_refund_amount_paise: 0,
  status: "shipped",
  file_url: "buyer/studio-locked/plate.stl",
  quote_audit_snapshot: {
    pricing: { settlement: { total: 14869, cgst: 120, sgst: 120, igst: 0 } },
  },
};
const other = {
  ...plate,
  payment_amount_paise: 0,
  quote_audit_snapshot: {
    pricing: { settlement: { total: 3201, cgst: 0, sgst: 0, igst: 60 } },
  },
};
const costs = {
  material: 4200,
  machine: 3100,
  labour: 300,
  fees: 270,
  shipping: 9100,
  other: 900,
};
it("counts delivery once, subtracts saved GST and supports losses", () => {
  expect(studioRevenue([other, plate])).toEqual({
    gross: 18070,
    tax: 300,
    revenue: 17770,
  });
  expect(costSummary(17770, costs)).toEqual({ total: 17870, profit: -100 });
});
it.each([
  { payment_refund_amount_paise: 1 },
  { payment_status: "pending" },
  { payment_amount_paise: 12 },
  { status: "cancelled" },
  { file_url: "classic.stl" },
])("hides unreconciled figures for %j", (patch) => {
  expect(studioRevenue([plate, { ...other, ...patch }])).toBeNull();
});
it.each([{ fees: -1 }, { material: 0.1 }, { recorded_by: "buyer" }])(
  "rejects invalid input %j",
  (patch) =>
    expect(costsSchema.safeParse({ ...costs, ...patch }).success).toBe(false),
);
