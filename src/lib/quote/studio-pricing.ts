import { z } from "zod";
import { getHighestCartDiscountTier } from "./pricing-waterfall";

const amount = z.number().finite().min(0).max(1_000_000);
const percent = z.number().min(0).max(100);
export const printers = ["A1", "A2L", "X2D"] as const;
// Keep existing signed X1C plates and historical pricing overrides readable.
const storedPrinter = z.enum([...printers, "X1C"] as const);
export const finishes = ["none", "sanded", "sanded-painted"] as const;
export const optionsSchema = z
  .object({
    machineEnabled: z.boolean(),
    setup: amount,
    minimumMachine: amount,
    validityHours: z.number().int().min(1).max(168),
    overrides: z
      .array(
        z.object({
          printer: storedPrinter,
          material: z.string().max(80),
          rate: amount,
        }),
      )
      .max(200),
    igst: percent,
  })
  .strict()
  .refine(
    (v) =>
      new Set(v.overrides.map((r) => r.printer + "/" + r.material)).size ===
      v.overrides.length,
    "Duplicate printer override",
  );
export const defaults: z.infer<typeof optionsSchema> = {
  machineEnabled: true,
  setup: 0,
  minimumMachine: 0,
  validityHours: 24,
  overrides: [],
  igst: 0,
};
export const settingsSchema = z
  .object({
    studio_options: optionsSchema,
    overhead_percent: percent,
    margin_percentage: percent,
    material_markup_percent: percent,
    minimum_order_value: amount,
    post_processing_multipliers: z.object({
      none: z.literal(0),
      sanded: z.number().min(0).max(10),
      "sanded-painted": z.number().min(0).max(10),
    }),
    cart_discount_enabled: z.boolean(),
    cart_discount_tiers: z
      .array(
        z.object({
          minCartValue: amount.positive(),
          discountPercent: percent.positive().lt(100),
        }),
      )
      .max(50),
    gst_enabled: z.boolean(),
    gst_inclusive_pricing: z.boolean(),
    cgst_percent: percent,
    sgst_percent: percent,
    delivery_charge_threshold: amount,
    default_delivery_charge: amount,
    state: z.string().nullable(),
  })
  .superRefine((s, c) => {
    const tiers = s.cart_discount_tiers;
    if (
      (s.cart_discount_enabled && !tiers.length) ||
      new Set(tiers.map((t) => Math.round(t.minCartValue * 100))).size !==
        tiers.length
    )
      c.addIssue({
        code: "custom",
        message: "Enter unique discount thresholds or turn discounts off.",
      });
    if (
      s.gst_enabled &&
      (!s.state?.trim() ||
        !s.studio_options.igst ||
        !(s.cgst_percent + s.sgst_percent))
    )
      c.addIssue({
        code: "custom",
        message:
          "Set the business state, local GST and interstate GST before enabling tax.",
      });
  });
export type StudioSettings = z.infer<typeof settingsSchema>;
export const plateSchema = z.object({
  printer: storedPrinter,
  grams: z.number().positive().max(100000),
  seconds: z.number().int().positive().max(100000000),
  materialId: z.string().min(1),
  rate: amount.positive(),
  machine: amount,
  difficulty: z.number().positive().max(100),
  quantity: z.number().int().min(1).max(100),
  finish: z.enum(finishes),
});
export type Plate = z.infer<typeof plateSchema>;
function checked(n: number) {
  const v = Math.round(n);
  if (!Number.isSafeInteger(v) || v < 0) throw Error("Invalid price");
  return v;
}
export const paise = (n: number) => checked(n * 100);
function portion(n: number, bp: number, denom = 10000) {
  if (!Number.isSafeInteger(n * bp))
    throw Error("Amount exceeds pricing limit");
  return checked((n * bp) / denom);
}
export function pricePlate(input: Plate, s: StudioSettings) {
  const p = plateSchema.parse(input);
  const o = s.studio_options;
  const rate = (material: string) =>
    o.overrides.find((r) => r.printer === p.printer && r.material === material)
      ?.rate;
  const hourly = o.machineEnabled
    ? (rate(p.materialId) ?? rate("") ?? p.machine)
    : 0;
  // The slicer already includes infill, supports, purge and layer speed.
  const filament = portion(Math.round(p.grams * 100), paise(p.rate), 100);
  const material =
    filament + portion(filament, paise(s.material_markup_percent));
  const machine = o.machineEnabled
    ? Math.max(paise(o.minimumMachine), portion(p.seconds, paise(hourly), 3600))
    : 0;
  const finish = portion(
    material + machine,
    checked(s.post_processing_multipliers[p.finish] * p.difficulty * 10000),
  );
  const direct = material + machine + finish + paise(o.setup);
  const overhead = portion(direct, paise(s.overhead_percent));
  const margin = portion(direct, paise(s.margin_percentage));
  const times = (n: number) => checked(n * p.quantity);
  const total = times(direct + overhead + margin);
  if (!total) throw Error("Zero price requires review");
  return {
    hourly,
    materialPaise: times(material),
    machinePaise: times(machine),
    setupPaise: times(paise(o.setup)),
    postProcessingPaise: times(finish),
    overheadPaise: times(overhead),
    marginPaise: times(margin),
    overheadBasisPoints: paise(s.overhead_percent),
    marginBasisPoints: paise(s.margin_percentage),
    costPaise: times(direct + overhead),
    priceBeforeTaxPaise: total,
  };
}
export function bulk(subtotal: number, s: StudioSettings) {
  const tier = getHighestCartDiscountTier(
    subtotal / 100,
    s.cart_discount_tiers,
    s.cart_discount_enabled,
  );
  const percent = tier?.discountPercent ?? 0;
  const next = s.cart_discount_enabled
    ? s.cart_discount_tiers
        .filter((t) => paise(t.minCartValue) > subtotal)
        .sort((a, b) => a.minCartValue - b.minCartValue)[0]
    : undefined;
  return {
    percent,
    discount: portion(subtotal, paise(percent)),
    next: next
      ? {
          gap: paise(next.minCartValue) - subtotal,
          percent: next.discountPercent,
        }
      : null,
  };
}
export function settle(net: number, s: StudioSettings, state = "") {
  const base = Math.max(checked(net), paise(s.minimum_order_value));
  const interstate =
    !!state && state.trim().toLowerCase() !== s.state?.trim().toLowerCase();
  const central = s.gst_enabled && !interstate ? paise(s.cgst_percent) : 0;
  const rate = s.gst_enabled
    ? interstate
      ? paise(s.studio_options.igst)
      : central + paise(s.sgst_percent)
    : 0;
  const inclusive = s.gst_inclusive_pricing;
  const tax = portion(base, rate, inclusive ? 10000 + rate : 10000);
  const cgst = rate ? portion(tax, central, rate) : 0;
  const delivery =
    base >= paise(s.delivery_charge_threshold)
      ? 0
      : paise(s.default_delivery_charge);
  return {
    base,
    minimum: base - net,
    tax,
    cgst,
    sgst: interstate ? 0 : tax - cgst,
    igst: interstate ? tax : 0,
    inclusive,
    extra: inclusive ? 0 : tax,
    delivery,
    total: base + (inclusive ? 0 : tax) + delivery,
  };
}
// Allocate each last paisa exactly once, even across many small plates.
export function distribute(value: number, weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0);
  let seen = 0,
    used = 0;
  return weights.map((w, i) => {
    seen += w;
    const cumulative = sum
      ? Number(
          (BigInt(value) * BigInt(seen) + BigInt(Math.floor(sum / 2))) /
            BigInt(sum),
        )
      : i === 0
        ? value
        : used;
    const part = cumulative - used;
    used = cumulative;
    return part;
  });
}
