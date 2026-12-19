import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/orders/[orderId]/file/route";
const mock = vi.hoisted(() => ({
  auth: vi.fn(),
  query: vi.fn(),
  filter: vi.fn(),
  sign: vi.fn(),
}));
vi.mock("@/lib/admin/request", () => ({ requireAdminRequest: mock.auth }));
vi.mock("@/lib/admin/files", () => ({ getAdminOrderFileDownloadUrl: vi.fn() }));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({
    from: () => ({
      select() {
        return this;
      },
      eq: mock.filter,
      maybeSingle: mock.query,
    }),
    storage: { from: () => ({ createSignedUrl: mock.sign }) },
  }),
}));
const get = (index = "0") =>
  GET(new Request("https://test.local/file?original=" + index), {
    params: Promise.resolve({ orderId: "order" }),
  });
beforeEach(() => {
  vi.resetAllMocks();
  mock.auth.mockResolvedValue({});
  mock.filter.mockReturnThis();
  mock.query.mockResolvedValueOnce({
    data: { user_id: "owner", quote_version_id: "version", file_url: "plate" },
  });
});
it("requires admin access before looking up files", async () => {
  mock.auth.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  });
  expect((await get())?.status).toBe(403);
  expect(mock.query).not.toHaveBeenCalled();
});
it.each(["-1", "100", "../plate", "0"])(
  "rejects invalid indexes or missing accepted orders %s",
  async (index) => {
    mock.query.mockResolvedValue({ data: null });
    expect((await get(index))?.status).toBe(404);
    expect(mock.sign).not.toHaveBeenCalled();
  },
);
it("signs only the original for this accepted order and owner", async () => {
  mock.query.mockResolvedValue({
    data: {
      model_metadata: {
        originals: [{ name: "Part.stl", size: 134, digest: "a".repeat(64) }],
      },
    },
  });
  mock.sign.mockResolvedValue({
    data: { signedUrl: "https://test.local/download" },
  });
  const response = await get();
  expect(response?.status).toBe(307);
  expect(response?.headers.get("cache-control")).toContain("no-store");
  for (const pair of [
    ["id", "version"],
    ["user_id", "owner"],
    ["order_id", "order"],
    ["status", "accepted"],
  ])
    expect(mock.filter).toHaveBeenCalledWith(...pair);
  expect(mock.sign).toHaveBeenCalledWith(
    "owner/studio-locked/version.original-0.stl",
    60,
    { download: "Part.stl" },
  );
});
