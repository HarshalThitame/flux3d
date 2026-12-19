import { z } from "zod";

export const costLabels = {
  material: "Material",
  machine: "Machine",
  labour: "Labour & finishing",
  shipping: "Packing & delivery",
  fees: "Payment fees",
  other: "Other costs",
};
export const costFields = Object.keys(
  costLabels,
) as (keyof typeof costLabels)[];
const paise = z.number().int().min(0).max(2147483647);
export const costsSchema = z
  .object({
    material: paise,
    machine: paise,
    labour: paise,
    shipping: paise,
    fees: paise,
    other: paise,
  })
  .strict();
export type Costs = z.infer<typeof costsSchema>;
export function costSummary(revenue: number, costs: Costs) {
  const total = costFields.reduce((sum, k) => sum + costs[k], 0);
  return { total, profit: revenue - total };
}

export function studioRevenue(
  rows: {
    payment_status: string;
    payment_refund_status: string | null;
    payment_refund_amount_paise: number | null;
    payment_amount_paise: number;
    file_url: string;
    status: string;
    quote_audit_snapshot?: {
      pricing?: {
        settlement?: {
          cgst: number;
          sgst: number;
          igst: number;
          total: number;
        };
      };
    };
  }[],
) {
  let gross = 0,
    tax = 0;
  for (const row of rows) {
    const s = row.quote_audit_snapshot?.pricing?.settlement;
    if (
      !s ||
      !row.file_url?.includes("/studio-locked/") ||
      row.payment_status !== "paid" ||
      row.status === "cancelled" ||
      (row.payment_refund_status ?? "none") !== "none" ||
      Number(row.payment_refund_amount_paise) > 0 ||
      ![s.cgst, s.sgst, s.igst, s.total].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      )
    )
      return null;
    gross += s.total;
    tax += s.cgst + s.sgst + s.igst;
  }
  const charges = rows.filter((r) => r.payment_amount_paise > 0);
  if (
    charges.length !== 1 ||
    Number(charges[0].payment_amount_paise) !== gross ||
    tax > gross
  )
    return null;
  return { gross, tax, revenue: gross - tax };
}
