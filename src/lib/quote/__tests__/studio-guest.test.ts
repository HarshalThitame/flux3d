import { afterEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { guestOwner } from "../studio-access";

const mock = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  from: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: () => mock }));
vi.mock("@/lib/auth/server", () => ({ getCurrentUserProfile: vi.fn() }));
vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => mock,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

function enable() {
  vi.stubEnv("FLUX_STUDIO_PUBLIC", "1");
  vi.stubEnv("FLUX_STUDIO_KEY", "a".repeat(64));
  vi.stubEnv("FLUX_STUDIO_GUEST_SLICING", "1");
}

it("does not issue sessions while disabled", async () => {
  vi.stubEnv("FLUX_STUDIO_GUEST_SLICING", "0");
  expect(await guestOwner(true)).toBeNull();
  expect(mock.from).not.toHaveBeenCalled();
});

it("stores only the digest and scopes the opaque cookie to the host", async () => {
  enable();
  vi.stubEnv("NODE_ENV", "production");
  const db = {
    insert: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    single: () => ({ data: { id: "abc" } }),
  };
  mock.from.mockReturnValue(db);
  expect(await guestOwner(true)).toBe("guest:abc");
  const [name, token, options] = mock.set.mock.calls[0];
  expect(name).toBe("__Host-flux-studio");
  expect(options).toEqual({
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 86400,
  });
  expect(token).toMatch(/^[\w-]{43}$/);
  expect(db.insert).toHaveBeenCalledWith({
    digest: createHash("sha256").update(token).digest("hex"),
  });
});

it("rejects expired sessions without silently replacing ownership on reads", async () => {
  enable();
  mock.get.mockReturnValue({ value: "a".repeat(43) });
  const db = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    maybeSingle: () => ({ data: null }),
  };
  mock.from.mockReturnValue(db);
  expect(await guestOwner()).toBeNull();
  expect(db.gt).toHaveBeenCalledWith("expires_at", expect.any(String));
  expect(mock.set).not.toHaveBeenCalled();
});
