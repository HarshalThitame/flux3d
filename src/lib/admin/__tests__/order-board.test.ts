import { expect, it } from "vitest";
import {
  boardFilter,
  istInput,
  istRange,
  orderPath,
  planSchema,
} from "../order-board";

it("uses IST boundaries across the new year", () => {
  const now = Date.parse("2026-12-31T18:30:00Z");
  expect(istRange(7, now)).toEqual({
    dateFrom: "2026-12-26",
    dateTo: "2027-01-01",
  });
  expect(istRange(1, now - 1).dateTo).toBe("2026-12-31");
  expect(istInput(new Date(now).toISOString())).toBe("2027-01-01T00:00");
});
it("rejects impossible dates and unknown queues and strips untrusted selection fields", () => {
  expect(boardFilter.safeParse({ dateFrom: "2026-02-29" }).success).toBe(false);
  expect(
    boardFilter.safeParse({ dateFrom: "2026-12-20", dateTo: "2026-12-18" })
      .success,
  ).toBe(false);
  expect(boardFilter.safeParse({ queue: "bad" }).success).toBe(false);
  expect(
    boardFilter.parse({ source: "whatsapp", ids: ["abc"], query: "  PLA " }),
  ).toEqual({ source: "whatsapp", query: "PLA" });
});
it("keeps WhatsApp shop and custom workflows distinct", () => {
  expect(orderPath({ kind: "shop", id: "1" })).toBe("/admin/3d-shop/orders/1");
  expect(orderPath({ kind: "custom", id: "1" })).toBe("/admin/custom-orders/1");
  expect(orderPath({ kind: "quote", id: "1" })).toBe("/admin/orders/1");
});
it("requires a printer for running jobs and disallows client attribution", () => {
  const plan = {
    g: crypto.randomUUID(),
    actor: "other",
    expected: 0,
    machine: "  ",
    next_stage: "running",
    finish_time: null,
    dispatch_time: null,
  };
  expect(planSchema.safeParse(plan).success).toBe(false);
  expect(planSchema.parse({ ...plan, machine: "A2L" })).not.toHaveProperty(
    "actor",
  );
  expect(planSchema.safeParse({ ...plan, next_stage: "shipped" }).success).toBe(
    false,
  );
});
