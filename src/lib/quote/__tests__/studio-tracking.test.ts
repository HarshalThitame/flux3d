import { beforeEach, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/admin/orders/route";
const m = vi.hoisted(() => ({ auth: vi.fn(), write: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/admin/request", () => ({ requireAdminRequest: m.auth }));
vi.mock("@/lib/admin/auditLog", () => ({ logAdminAction: m.audit }));
vi.mock("@/lib/admin/queries", () => ({ updateAdminOrderTracking: m.write }));
vi.mock("@/lib/rate-limit", () => ({
  rateLimitResponse: () => ({ success: true }),
}));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({
    from: () => ({ select: () => ({ or: () => ({ data: [] }) }) }),
  }),
}));
vi.mock("@/lib/email/triggers", () => ({ sendOrderShipped: vi.fn() }));
const groupId = "12345678-0000-4000-8000-123456789012";
const patch = (tracking_url: string) =>
  PATCH(
    new Request("https://test.local/api/admin/orders", {
      method: "PATCH",
      body: JSON.stringify({
        groupId,
        tracking_number: "TEST123",
        courier_name: "Sample",
        tracking_url,
      }),
    }),
  );
beforeEach(() => {
  vi.resetAllMocks();
  m.auth.mockResolvedValue({ user: { id: "admin" } });
  m.write.mockImplementation((id, fields) => ({
    id,
    ...fields,
    status: "printing",
  }));
});
it.each([
  "javascript:alert(1)",
  "http://test.invalid/",
  "https://user@example.invalid/",
])("rejects unsafe tracking URL %s", async (url) => {
  expect((await patch(url))?.status).toBe(400);
  expect(m.write).not.toHaveBeenCalled();
});
it("saves courier details for the group and audits the change", async () => {
  const url = "https://example.invalid/tracking/TEST123";
  expect((await patch(url))?.status).toBe(200);
  expect(m.write).toHaveBeenCalledWith(groupId, {
    tracking_number: "TEST123",
    courier_name: "Sample",
    tracking_url: url,
  });
  expect(m.audit).toHaveBeenCalledWith(
    expect.objectContaining({
      admin_id: "admin",
      target_id: groupId,
      action: "update_order_tracking",
    }),
  );
});
