import { it, expect } from "vitest";
import { displayStage, nextStatuses } from "../oms-status";
it("keeps payment separate from production", () => {
  expect(displayStage("PAYMENT_RECEIVED")).toBe("CONFIRMED");
  expect(nextStatuses("PAYMENT_PENDING", false)).toEqual([
    "IN_PRODUCTION",
    "CANCELLED",
  ]);
  expect(nextStatuses("IN_PRODUCTION", false)).toContain("PACKED");
});
it("lets Shiprocket own linked shipping transitions", () => {
  expect(nextStatuses("PACKED", true)).toEqual([]);
  expect(nextStatuses("PACKED", false)).toContain("SHIPPED");
  expect(nextStatuses("SHIPPED", true)).toEqual([]);
  expect(nextStatuses("DELIVERED", true)).toEqual([]);
});
