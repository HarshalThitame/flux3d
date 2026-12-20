export interface PaymentPreview {
  id: string;
  method: string;
  date: string;
  last4: string;
  match: "order" | "phone" | "manual";
  amountPaise: number;
  due: number;
  orderNumber: string;
}

export function paymentIds(text: string) {
  const ids = text.split(/[\s,;]+/).filter(Boolean);
  if (
    !ids.length ||
    ids.some((id) => !/^pay_[a-zA-Z0-9]+$/.test(id) || id.length > 128)
  )
    throw new Error("Enter valid Razorpay IDs starting with pay_.");
  if (new Set(ids).size !== ids.length)
    throw new Error("Duplicate payment ID. Enter each ID only once.");
  return ids;
}

// All previews see the same starting balance. Each confirmed payment reduces
// the balance expected by the next locked ledger transaction.
export function preparePayments(rows: PaymentPreview[]) {
  const first = rows[0];
  const initial = Math.round(first.due * 100);
  let remaining = initial;
  const payments = rows.map((row) => {
    if (
      row.orderNumber !== first.orderNumber ||
      Math.round(row.due * 100) !== initial
    )
      throw new Error("The order changed during verification. Fetch again.");
    const due = remaining / 100;
    remaining -= row.amountPaise;
    if (remaining < 0)
      throw new Error(
        "Combined payments exceed the order balance. Check the IDs.",
      );
    return { ...row, due };
  });
  return {
    payments,
    total: (initial - remaining) / 100,
    remaining: remaining / 100,
  };
}
