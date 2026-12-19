import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { studioPaymentMode } from "../studio-mode";

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:57421");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "fixture");
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "fixture");
  vi.stubEnv("RAZORPAY_PAYMENTS_ENABLED", "true");
  vi.stubEnv("RAZORPAY_ENVIRONMENT", "test");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_fixture");
});
afterEach(() => vi.unstubAllEnvs());

it("blocks production test orders and callbacks", () => {
  expect(() => studioPaymentMode("start")).toThrow(/unavailable/);
  expect(() => studioPaymentMode("verify")).toThrow(/do not pay/);
});
it("allows isolated test checkout but protects shared production data", () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  expect(studioPaymentMode("start")).toBe("test");
  vi.stubEnv(
    "NEXT_PUBLIC_SUPABASE_URL",
    "https://jqgaebdtuasenyojvbsi.supabase.co",
  );
  expect(() => studioPaymentMode("start")).toThrow();
});
it("requires a matching live key and webhook configuration", () => {
  vi.stubEnv("RAZORPAY_ENVIRONMENT", "live");
  expect(() => studioPaymentMode("start")).toThrow();
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_fixture");
  expect(studioPaymentMode("start")).toBe("live");
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "");
  expect(() => studioPaymentMode("start")).toThrow();
});
it("allows recovery even while new payments are paused", () => {
  vi.stubEnv("RAZORPAY_ENVIRONMENT", "live");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_fixture");
  vi.stubEnv("RAZORPAY_PAYMENTS_ENABLED", "false");
  expect(() => studioPaymentMode("start")).toThrow();
  expect(studioPaymentMode("verify")).toBe("live");
});

it("allows explicitly enabled public sandbox payments with matching test credentials only", () => {
  vi.stubEnv("FLUX_STUDIO_TEST_CHECKOUT", "1");
  expect(studioPaymentMode("start")).toBe("test");
  expect(studioPaymentMode("verify")).toBe("test");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_fixture");
  expect(() => studioPaymentMode("start")).toThrow();
});

it("uses only the dedicated sandbox credentials together and refuses live mode", () => {
  vi.stubEnv("FLUX_STUDIO_TEST_CHECKOUT", "1");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_live_fixture");
  vi.stubEnv("FLUX_TEST_RZP_KEY_ID", "rzp_test_fixture");
  vi.stubEnv("FLUX_TEST_RZP_KEY_SECRET", "fixture");
  vi.stubEnv("FLUX_TEST_RZP_WEBHOOK_SECRET", "");
  expect(() => studioPaymentMode("start")).toThrow();
  vi.stubEnv("FLUX_TEST_RZP_WEBHOOK_SECRET", "fixture");
  expect(studioPaymentMode("start")).toBe("test");
  vi.stubEnv("RAZORPAY_ENVIRONMENT", "live");
  expect(() => studioPaymentMode("start")).toThrow();
});
