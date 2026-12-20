import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";
const auth = vi.hoisted(() =>
  vi.fn(async (): Promise<object> => ({ user: { id: "admin" } })),
);
vi.mock("@/lib/admin/request", () => ({ requireAdminRequest: auth }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function request(files: string[] = []) {
  const body = new FormData();
  body.set("text", "Rahul Ferrari");
  for (const type of files)
    body.append(
      "media",
      new File(
        ["sample"],
        type.startsWith("audio") ? "voice.webm" : "chat.png",
        { type },
      ),
    );
  return new Request("http://localhost", { method: "POST", body });
}
it("checks admin before processing", async () => {
  auth.mockResolvedValueOnce({ response: new Response(null, { status: 403 }) });
  expect((await POST(request())).status).toBe(403);
});
it("rejects unsupported files and excess screenshots", async () => {
  expect((await POST(request(["text/html"]))).status).toBe(400);
  expect((await POST(request(Array(6).fill("image/png")))).status).toBe(400);
});
it("handles missing server key", async () => {
  vi.stubEnv("OPENAI_API_KEY", "");
  expect((await POST(request())).status).toBe(503);
});
it("combines text, screenshots and transcript into an unsaved preview", async () => {
  vi.stubEnv("OPENAI_API_KEY", "test");
  const draft = {
    name: "Rahul",
    phone: "",
    address: "",
    items: [{ product: "Ferrari", details: "red", quantity: 2, price: null }],
    shipping: null,
    tax: null,
    discount: null,
    advance: 100,
    notes: "",
    warnings: [],
  };
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ text: "two red" }))
    .mockResolvedValueOnce(
      Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: { role: "assistant", content: JSON.stringify(draft) },
          },
        ],
      }),
    );
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url === "data:," ? Promise.resolve(new Response()) : fetchMock(url, init),
  );
  const res = await POST(request(["audio/webm", "image/png", "image/png"]));
  expect(await res.json()).toEqual({ draft, transcript: "two red" });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(
    JSON.parse(fetchMock.mock.calls[1][1].body).messages[1].content,
  ).toHaveLength(3);
});
