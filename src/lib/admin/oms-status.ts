const preProduction = ["IN_PRODUCTION", "CANCELLED"];
const flow: Record<string, string[]> = {
  DRAFT: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: preProduction,
  PAYMENT_PENDING: preProduction,
  PAYMENT_RECEIVED: preProduction,
  PAYMENT_FAILED: preProduction,
  ON_HOLD: preProduction,
  PRINT_FAILED: preProduction,
  IN_PRODUCTION: ["PACKED", "CANCELLED"],
  QUALITY_CHECK: ["PACKED", "IN_PRODUCTION"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  RETURN_REQUESTED: ["RETURNED"],
  DELIVERED: ["RETURNED"],
};
export function nextStatuses(status: string, linked: boolean) {
  const choices = flow[status] ?? [];
  return linked
    ? choices.filter(
        (s) => s === "IN_PRODUCTION" || s === "PACKED" || s === "CONFIRMED",
      )
    : choices;
}
export function displayStage(status: string) {
  if (
    ["PAYMENT_PENDING", "PAYMENT_RECEIVED", "PAYMENT_FAILED"].includes(status)
  )
    return "CONFIRMED";
  return status === "QUALITY_CHECK" ? "IN_PRODUCTION" : status;
}
