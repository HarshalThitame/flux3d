import { describe, it, expect } from "vitest";
import {
  bulk,
  settle,
  pricePlate,
  settingsSchema,
  defaults,
  distribute,
  printers,
  type Plate,
} from "../studio-pricing";
const s = settingsSchema.parse({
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
});
const pla: Plate = {
  printer: "A1",
  materialId: "pla",
  rate: 3.4,
  machine: 40,
  difficulty: 1.1,
  finish: "none",
  grams: 100,
  seconds: 18000,
  quantity: 1,
};
describe("Studio server pricing", () => {
  it("bills the actual weight including supports and actual time exactly once", () => {
    expect(pricePlate(pla, s)).toMatchObject({
      materialPaise: 34000,
      machinePaise: 20000,
      overheadPaise: 1080,
      marginPaise: 2700,
      priceBeforeTaxPaise: 57780,
    });
    expect(settle(57780, s).total).toBe(57780);
  });
  it("charges delivery for the 50g PETG example", () => {
    expect(
      settle(
        pricePlate(
          {
            ...pla,
            materialId: "petg",
            grams: 50,
            seconds: 7200,
            rate: 4,
            machine: 80,
          },
          s,
        ).priceBeforeTaxPaise,
        s,
      ).total,
    ).toBe(48420);
  });
  it.each([6, 7, 7.5])("respects explicit zero machine rate, ₹%i/g", (rate) => {
    expect(pricePlate({ ...pla, rate, machine: 0 }, s)).toMatchObject({
      machinePaise: 0,
      materialPaise: rate * 10000,
    });
  });
  it.each([...printers])(
    "uses printer %s overrides in priority order",
    (printer) => {
      const cfg = {
        ...s,
        studio_options: {
          ...defaults,
          overrides: [
            { printer, material: "", rate: 60 },
            { printer, material: "pla", rate: 0 },
          ],
        },
      };
      expect(pricePlate({ ...pla, printer }, cfg).hourly).toBe(0);
      expect(
        pricePlate({ ...pla, printer, materialId: "petg" }, cfg).hourly,
      ).toBe(60);
    },
  );
  it("repeats setup, minimum machine cost and finish per identical plate", () => {
    const q = pricePlate(
      { ...pla, finish: "sanded", quantity: 3 },
      { ...s, studio_options: { ...defaults, setup: 10, minimumMachine: 260 } },
    );
    expect(q).toMatchObject({
      machinePaise: 78000,
      setupPaise: 3000,
      postProcessingPaise: 29700,
    });
  });
  it.each([
    [499999, 0],
    [500000, 25000],
    [999999, 50000],
    [1000000, 100000],
    [1200000, 120000],
  ])("applies highest eligible tier once at %i", (n, d) =>
    expect(bulk(n, s).discount).toBe(d),
  );
  it("applies order floor after promotions before delivery", () => {
    expect(settle(49999, s).delivery).toBe(9900);
    expect(settle(50000, s).delivery).toBe(0);
    expect(settle(43000, { ...s, minimum_order_value: 500 })).toMatchObject({
      minimum: 7000,
      total: 50000,
    });
  });
  it("splits GST with exact inclusive, exclusive and interstate totals", () => {
    const tax = {
      ...s,
      gst_enabled: true,
      cgst_percent: 9,
      sgst_percent: 9,
      studio_options: { ...defaults, igst: 18 },
    };
    expect(settle(118000, tax)).toMatchObject({
      tax: 18000,
      extra: 0,
      cgst: 9000,
      sgst: 9000,
      total: 118000,
    });
    expect(
      settle(100000, { ...tax, gst_inclusive_pricing: false }, "Gujarat"),
    ).toMatchObject({ tax: 18000, extra: 18000, igst: 18000, total: 118000 });
  });
  it("rejects missing rates, duplicate tiers and invalid quantities", () => {
    expect(() => pricePlate({ ...pla, quantity: 1.2 }, s)).toThrow();
    expect(() => pricePlate({ ...pla, rate: NaN }, s)).toThrow();
    expect(() =>
      settingsSchema.parse({
        ...s,
        cart_discount_tiers: [
          ...s.cart_discount_tiers,
          ...s.cart_discount_tiers,
        ],
      }),
    ).toThrow();
  });
  it("conserves paise across uneven plates", () => {
    for (let n = 0; n < 200; n++)
      expect(distribute(n, [1, 3, 99, 0, 102]).reduce((a, b) => a + b, 0)).toBe(
        n,
      );
  });
});
