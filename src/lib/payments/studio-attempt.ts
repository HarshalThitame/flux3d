import { createAdminSupabaseClient } from "@/lib/admin/server";
import { tryUpdatePaymentAttemptStatus } from "./state";

// Called only after verifying checkout or webhook signature, captured payment and amount.
export async function confirmStudioAttempt(input: {
  reference: string;
  owner: string;
  orderId: string;
  paymentId: string;
  amountPaise: number;
  webhook?: boolean;
  method?: string | null;
}) {
  const db = createAdminSupabaseClient();
  for (let retry = 0; retry < 3; retry++) {
    const { data, error } = await db
      .from("payment_attempts")
      .select("id,status,provider_payment_id")
      .eq("provider", "razorpay")
      .eq("internal_order_type", "custom_quote")
      .eq("internal_order_id", input.reference)
      .eq("customer_id", input.owner)
      .eq("provider_order_id", input.orderId)
      .eq("amount_paise", input.amountPaise)
      .eq("currency", "INR")
      .single();
    if (
      error ||
      !data ||
      (data.provider_payment_id && data.provider_payment_id !== input.paymentId)
    )
      throw Error("Payment attempt does not match the captured checkout.");
    if (data.status === "paid") return data.id;
    if (!["pending", "authorized", "captured"].includes(data.status))
      throw Error("Payment status requires review.");
    const saved = await tryUpdatePaymentAttemptStatus(
      data.id,
      data.status,
      "paid",
      {
        provider_payment_id: input.paymentId,
        payment_method: input.method ?? null,
        captured_at: new Date().toISOString(),
      },
      {
        actorId: input.owner,
        actorRole: input.webhook ? "system" : "customer",
        reason: "Verified captured Studio payment",
      },
    );
    if (saved) return data.id;
    // A concurrent webhook changed the status. Re-read the same bound attempt.
  }
  throw Error("Could not confirm payment. Verify again without paying.");
}
