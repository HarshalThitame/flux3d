import { it, expect, vi } from "vitest";
import ExcelJS from "exceljs";
import { POST } from "./route";
const { read, auth } = vi.hoisted(() => ({ read: vi.fn(), auth: vi.fn() }));
vi.mock("@/lib/admin/read-order-board", () => ({ readOrderBoard: read }));
vi.mock("@/lib/admin/request", () => ({ requireAdminRequest: auth }));
vi.mock("@/lib/rate-limit", () => ({
  rateLimitResponse: async () => ({ success: true }),
}));
const id = "721b230c-976d-497a-966a-9392d7757528";
const row = {
  id,
  kind: "shop",
  source: "whatsapp",
  number: "S-100",
  customer: "=Sample",
  stage: "packed",
  amount: 560,
  placed: "2026-12-19T18:30:00Z",
};
function request(format: string) {
  return new Request("https://example.test/api/admin/orders/export", {
    method: "POST",
    body: JSON.stringify({
      format,
      filter: { source: "all", queue: "ready" },
      groupIds: [id],
    }),
  });
}
it("returns the admin guard response before reading any data", async () => {
  auth.mockResolvedValueOnce({ response: new Response(null, { status: 403 }) });
  expect((await POST(request("csv"))).status).toBe(403);
  expect(read).not.toHaveBeenCalled();
});
it.each(["csv", "xlsx", "pdf"])(
  "exports the selected queue as %s",
  async (format) => {
    auth.mockResolvedValue({ user: { id } });
    read.mockResolvedValueOnce({ total: 1, rows: [row] });
    const res = await POST(request(format));
    expect(res.status).toBe(200);
    expect(read).toHaveBeenLastCalledWith(
      { source: "all", queue: "ready" },
      1,
      5000,
      [id],
    );
    const bytes = await res.arrayBuffer();
    if (format === "pdf")
      expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe("%PDF-");
    if (format === "csv")
      expect(Buffer.from(bytes).toString()).toContain("'=Sample");
    if (format === "xlsx") {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(bytes);
      expect(book.worksheets[0].getCell("C2").value).toBe("WhatsApp");
    }
  },
);
it("refuses a silently truncated export", async () => {
  auth.mockResolvedValue({ user: { id } });
  read.mockResolvedValueOnce({ total: 5001, rows: [] });
  expect((await POST(request("xlsx"))).status).toBe(400);
});
