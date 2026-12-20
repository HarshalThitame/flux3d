"use client";

import { useState } from "react";
import { CreditCard, Plus, Check, X } from "lucide-react";

interface Transaction {
  id: string;
  amount: number;
  payment_method: string;
  payment_status: string;
  reference_id?: string;
  notes?: string;
  transaction_date: string;
}

const METHOD_LABELS: Record<string, string> = {
  upi: "UPI",
  cash: "Cash",
  bank_transfer: "Bank Transfer",
  razorpay: "Razorpay",
  card: "Card",
  whatsapp_payment: "WhatsApp Pay",
  cod: "COD",
  other: "Other",
};

const METHODS = Object.entries(METHOD_LABELS);

interface PaymentHistoryProps {
  orderId: string;
  transactions: Transaction[];
  onRecorded: () => void;
}

export default function PaymentHistory({
  orderId,
  transactions,
  onRecorded,
}: PaymentHistoryProps) {
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    amount: "",
    paymentMethod: "upi",
    referenceId: "",
    notes: "",
    transactionDate: new Date().toISOString().slice(0, 16),
  });

  const razorpay = form.paymentMethod === "razorpay";
  const [preview, setPreview] = useState<{
    id: string;
    method: string;
    date: string;
    last4: string;
    match: "order" | "phone";
    amountPaise: number;
    due: number;
    orderNumber: string;
  } | null>(null);
  const [error, setError] = useState("");
  const reset = () => {
    setError("");
    setPreview(null);
  };
  const record = async () => {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/oms/orders/${orderId}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          razorpay
            ? {
                paymentMethod: "razorpay",
                referenceId: form.referenceId.trim(),
                notes: form.notes,
                action: preview ? "confirm" : "preview",
                confirmation: preview ?? undefined,
              }
            : form,
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setPreview(null);
        setError(data.error || "Payment could not be verified.");
        return;
      }
      if (razorpay && !preview) {
        setPreview(data.preview);
        return;
      }
      reset();
      setShowForm(false);
      setForm({
        amount: "",
        paymentMethod: "upi",
        referenceId: "",
        notes: "",
        transactionDate: new Date().toISOString().slice(0, 16),
      });
      onRecorded();
    } catch {
      setPreview(null);
      setError("Request interrupted. Refresh payment history before retrying.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-gray-50">
        <div className="flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-gray-500" />
          <h3 className="text-sm font-semibold text-gray-700">
            Payment History
          </h3>
        </div>
        <button
          disabled={loading}
          onClick={() => {
            reset();
            setShowForm((v) => !v);
          }}
          className="flex items-center gap-1 text-xs text-indigo-600 font-medium hover:text-indigo-800 transition-colors"
        >
          {showForm ? (
            <X className="w-3.5 h-3.5" />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
          {showForm ? "Cancel" : "Record Payment"}
        </button>
      </div>

      {/* Record payment form */}
      {showForm && (
        <fieldset
          disabled={loading}
          className="min-w-0 px-4 py-3 border-b border-gray-100 bg-indigo-50/50 space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Method *
            </label>
            <select
              value={form.paymentMethod}
              onChange={(e) => {
                reset();
                setForm({
                  ...form,
                  paymentMethod: e.target.value,
                  referenceId: "",
                });
              }}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            >
              {METHODS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          {razorpay ? (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-gray-700">
                Razorpay Payment ID
                <input
                  className="mt-1 w-full rounded-lg border bg-white p-2 font-mono text-sm"
                  placeholder="pay_…"
                  value={form.referenceId}
                  onChange={(e) => {
                    reset();
                    setForm({ ...form, referenceId: e.target.value });
                  }}
                />
              </label>
              {preview && (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-white p-3 text-sm text-gray-800">
                  <strong className="text-emerald-800">
                    Captured · ₹{(preview.amountPaise / 100).toFixed(2)} ·{" "}
                    {preview.method.toUpperCase()}
                  </strong>
                  <p>
                    {new Date(preview.date).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}{" "}
                    IST {preview.last4 && " · •••• " + preview.last4}
                  </p>
                  <p>
                    Order {preview.orderNumber} · Balance after recording ₹
                    {(preview.due - preview.amountPaise / 100).toFixed(2)}
                  </p>
                  {preview.match === "phone" ? (
                    <p className="rounded bg-amber-50 p-2 text-amber-900">
                      Only the phone matches. Check that this payment belongs to
                      this order before confirming.
                    </p>
                  ) : (
                    <p>Order ID matched</p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  value={form.amount}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, amount: e.target.value }))
                  }
                  placeholder="500.00"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    Reference ID
                  </label>
                  <input
                    type="text"
                    value={form.referenceId}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, referenceId: e.target.value }))
                    }
                    placeholder="UPI ref / TxnID"
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    value={form.transactionDate}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        transactionDate: e.target.value,
                      }))
                    }
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  />
                </div>
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Notes
            </label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) =>
                setForm((p) => ({ ...p, notes: e.target.value }))
              }
              placeholder="Optional note..."
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            onClick={record}
            disabled={
              loading || (razorpay ? !form.referenceId.trim() : !form.amount)
            }
            className="w-full py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
          >
            {razorpay
              ? loading
                ? "Verifying…"
                : preview
                  ? "Confirm & Record"
                  : "Fetch Payment"
              : loading
                ? "Recording…"
                : "Record Payment"}
          </button>
        </fieldset>
      )}

      {/* Transaction list */}
      {transactions.length === 0 ? (
        <div className="px-4 py-6 text-center text-sm text-gray-400">
          No payments recorded yet.
        </div>
      ) : (
        <div className="divide-y divide-gray-50">
          {transactions.map((txn) => (
            <div key={txn.id} className="px-4 py-3 flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-green-100 flex items-center justify-center shrink-0 mt-0.5">
                <Check className="w-3.5 h-3.5 text-green-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-gray-900 text-sm">
                    ₹{Number(txn.amount).toFixed(2)}
                  </span>
                  <span className="text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded font-medium">
                    {METHOD_LABELS[txn.payment_method] || txn.payment_method}
                  </span>
                  {txn.reference_id && (
                    <span className="text-xs text-gray-400 font-mono">
                      {txn.reference_id}
                    </span>
                  )}
                </div>
                {txn.notes && (
                  <p className="text-xs text-gray-400 mt-0.5">{txn.notes}</p>
                )}
              </div>
              <div className="text-xs text-gray-400 whitespace-nowrap shrink-0">
                {new Date(txn.transaction_date).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
