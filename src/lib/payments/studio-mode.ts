import "server-only";
import { getRazorpayConfig } from "./razorpay";

// Public test checkout requires explicit opt-in and the database fulfilment hold.
function configuredMode(operation: "start" | "verify") {
  const config = getRazorpayConfig();
  const production =
    process.env.VERCEL_ENV === "production" ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.split("/")[2] ===
      "jqgaebdtuasenyojvbsi.supabase.co";
  if (
    !config ||
    (operation === "start" && !config.paymentsEnabled) ||
    (production &&
      config.environment !== "live" &&
      process.env.FLUX_STUDIO_TEST_CHECKOUT !== "1") ||
    !config.keyId.startsWith("rzp_" + config.environment + "_")
  )
    return null;
  return config.environment;
}

export function studioPaymentsAvailable() {
  return configuredMode("start") !== null;
}

export function studioPaymentMode(operation: "start" | "verify") {
  const mode = configuredMode(operation);
  if (!mode) {
    throw Error(
      operation === "start"
        ? "Studio payments are temporarily unavailable. Your cart is saved."
        : "Payment needs review. Please do not pay again.",
    );
  }
  return mode;
}
