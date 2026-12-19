import { expect, it, vi } from "vitest";
import { canNotifyOrder } from "../order-consent";
const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: read }) }) }),
  }),
}));
it.each([
  [true, "+91 9000090000", true],
  [false, "919000090000", false],
  [true, "919000090001", false],
  [true, null, false],
])("checks opt-in %s against %s", async (opt, phone, allowed) => {
  read.mockResolvedValueOnce({
    data: { whatsapp_opt_in: opt, phone_canonical: phone },
  });
  expect(await canNotifyOrder("buyer", "9000090000")).toBe(allowed);
});
it("does not send on lookup failure", async () => {
  read.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
  expect(await canNotifyOrder("buyer", "9000090000")).toBe(false);
});
