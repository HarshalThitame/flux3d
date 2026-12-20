import { expect, it, vi, beforeEach } from "vitest";
import {
  summarize,
  csv,
  type Session,
} from "@/app/admin/instant-quote/metrics";
import { isStudioOperator, recordStudio } from "../studio-activity";
const mock = vi.hoisted(() => ({ insert: vi.fn(), auth: vi.fn() }));
vi.mock("next/server", () => ({ after: (fn: () => void) => fn() }));
vi.mock("@/lib/auth/server", () => ({ getCurrentUserProfile: mock.auth }));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({ from: () => ({ insert: mock.insert }) }),
}));
const id = "00000000-0000-4111-8111-000000000000";
const at = "2026-01-01T00:00:00Z";
const now = Date.parse(at) + 86400000;
const event = { id: 1, at, actor: null };
const quote = { ...event, kind: "Quoted", detail: { total: 99000 } };
const session: Session = {
  id,
  last: at,
  note: null,
  remind: null,
  name: null,
  email: null,
  events: [quote],
  sales: [],
};
beforeEach(() => {
  vi.stubEnv("FLUX_STUDIO_OWNER_ID", id);
  vi.clearAllMocks();
});
it("requires both a pinned owner and an admin profile", async () => {
  for (const [user, isAdmin, ok] of [
    [id, true, true],
    [id, false, false],
    ["other", true, false],
  ]) {
    mock.auth.mockResolvedValue({ user: { id: user }, profile: { isAdmin } });
    expect(await isStudioOperator()).toBe(ok);
  }
});
it("ignores invalid journey headers and scopes retries to a server job", () => {
  mock.insert.mockResolvedValue({ error: null });
  for (const key of ["bad", id])
    recordStudio(
      new Request("https://test", { headers: { "x-iq-journey": key } }),
      id,
      "Job ready",
      {},
      "abc",
    );
  expect(mock.insert).toHaveBeenCalledTimes(1);
  expect(mock.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      dedupe: "Job ready:abc",
      journey: id,
      actor: id,
    }),
  );
});
it("deduplicates copies across plates and retains raw selections", () => {
  const v = {
    id,
    model: {
      dimensionsMm: { x: 1, y: 2, z: 3 },
      originals: [{ name: "a.stl", digest: "d", size: 42 }],
    },
  };
  const r = summarize(
    {
      ...session,
      events: [
        { ...event, kind: "Cart saved", detail: { versions: [v, v] } },
        quote,
        { ...event, kind: "Selected", detail: { count: 3 } },
      ],
    },
    now,
  );
  expect([r.selected, r.files.length, r.unique.length]).toEqual([3, 2, 1]);
});
it("allows recovery after 24h and never treats owner access as customer activity", () => {
  expect(summarize(session, now - 1).abandoned).toBe(false);
  expect(
    summarize(
      {
        ...session,
        events: [{ ...event, kind: "Owner preview", detail: {} }, quote],
      },
      now,
    ).abandoned,
  ).toBe(true);
  expect(
    summarize(
      {
        ...session,
        events: [{ ...event, kind: "Job failed", detail: {} }, quote],
      },
      now,
    ).abandoned,
  ).toBe(false);
});
it("only sums verified live plate amounts", () => {
  const sale = {
    version: id,
    order: id,
    number: "123",
    paid: true,
    test: false,
    mode: "live",
    amount: 81.21,
    started: at,
    verified: at,
    attempt: "paid",
    status: "confirmed",
    name: "A",
    phone: "",
  };
  const r = summarize(
    {
      ...session,
      sales: [
        sale,
        { ...sale, mode: "test" },
        { ...sale, mode: null },
        { ...sale, paid: false },
      ],
    },
    now,
  );
  expect(r.revenue).toBe(8121);
  expect(r.abandoned).toBe(false);
});
it("neutralises formulas in customer CSV fields", () => {
  expect(csv([summarize({ ...session, name: "=SUM(1)" }, now)])).toContain(
    "'=SUM",
  );
});
