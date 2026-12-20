import { z } from "zod";

export const sources = {
  all: "All sources",
  quote: "Instant Quote",
  shop: "3D Shop",
  whatsapp: "WhatsApp",
  custom: "Custom",
} as const;
export const queues = {
  all: "All orders",
  attention: "Action required",
  review: "Review",
  unpaid: "Payment due",
  confirmed: "Confirmed",
  printing: "Printing",
  production: "Production",
  ready: "Ready to ship",
  dispatch: "Dispatch today",
  transit: "In transit",
  done: "Delivered",
  late: "Overdue",
  cancelled: "Cancelled",
} as const;
export const sorts = {
  newest: "Newest first",
  oldest: "Oldest first",
  deadline: "Dispatch deadline",
  highest: "Highest amount",
  lowest: "Lowest amount",
  customer: "Customer A–Z",
  status: "Status A–Z",
} as const;
const keyOf = <T extends Record<string, string>>(obj: T) =>
  z.enum(Object.keys(obj) as [keyof T & string, ...(keyof T & string)[]]);
export const boardFilter = z
  .object({
    source: keyOf(sources).optional(),
    queue: keyOf(queues).optional(),
    sort: keyOf(sorts).optional(),
    query: z.string().trim().max(150).optional(),
    customer: z.enum(["guest", "registered"]).optional(),
    material: z.string().max(120).optional(),
    postProcessing: z.string().max(60).optional(),
    status: z.string().max(60).optional(),
    paymentStatus: z.string().max(60).optional(),
    dateFrom: z.iso.date().optional(),
    dateTo: z.iso.date().optional(),
  })
  .refine((f) => !f.dateFrom || !f.dateTo || f.dateFrom <= f.dateTo, {
    message: "Start date must precede or equal end date.",
  });
export type BoardFilter = z.infer<typeof boardFilter>;
export const planSchema = z
  .object({
    g: z.uuid(),
    expected: z.number().int().nonnegative(),
    machine: z.string().trim().max(80).nullable(),
    dispatch_time: z.iso.datetime().nullable(),
    finish_time: z.iso.datetime().nullable(),
    next_stage: z.enum(["queued", "running", "failed", "ready"]),
  })
  .refine((p) => p.next_stage !== "running" || Boolean(p.machine), {
    message: "Assign a printer before starting.",
  });
export type BoardRow = {
  id: string;
  kind: "quote" | "shop" | "custom";
  source: Exclude<keyof typeof sources, "all">;
  number: string | null;
  customer: string | null;
  phone: string | null;
  registered: boolean;
  stage: string;
  payment: string;
  paid: boolean;
  placed: string;
  amount: number;
  hours: number | null;
  grams: number | null;
  materials: string[] | null;
  line_ids: string[] | null;
  cancel_request: boolean;
  test: boolean;
  tracking: string | null;
  notes: string | null;
  courier: string | null;
  delivery: number;
  discount: number;
  final_price: number;
  printer: string | null;
  dispatch_at: string | null;
  finish_at: string | null;
  production: string | null;
  reprints: number | null;
  revision: number | null;
  alerts: string[];
  items:
    | {
        id: string;
        file: string | null;
        material: string;
        color: string;
        quantity: number;
        infill: number;
        layer: number;
        finish: string;
      }[]
    | null;
};
export type Board = {
  rows: BoardRow[];
  total: number;
  counts: Record<string, number> | null;
  materials: string[] | null;
  revenue: number;
  hours: number;
  bySource: Partial<
    Record<
      BoardRow["source"],
      { orders: number; receipts: number; attention: number }
    >
  > | null;
  load:
    | {
        printer: string | null;
        orders: number;
        hours: number;
        grams: number | null;
        failed: number;
      }[]
    | null;
};
export function orderPath(row: Pick<BoardRow, "kind" | "id">) {
  const root = {
    quote: "orders",
    shop: "3d-shop/orders",
    custom: "custom-orders",
  }[row.kind];
  return "/admin/" + root + "/" + row.id;
}
export function istInput(value: string | null) {
  return value
    ? new Date(Date.parse(value) + 19800000).toISOString().slice(0, 16)
    : "";
}
export function istRange(days: number, now = Date.now()) {
  const day = (ms: number) =>
    new Date(ms + 19800000).toISOString().slice(0, 10);
  return { dateFrom: day(now - (days - 1) * 86400000), dateTo: day(now) };
}
