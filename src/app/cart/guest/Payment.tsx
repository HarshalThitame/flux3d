"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getClientCspNonce } from "@/lib/csp-client";
import { resumeGuest, reviewGuest } from "./actions";

type Summary = NonNullable<Awaited<ReturnType<typeof reviewGuest>>["summary"]>;
type Provider = new (options: Record<string, unknown>) => { open: () => void };
const currency = (n: number) =>
  (n / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const fields = [
  ["fullName", "Full name", "name"],
  ["phone", "Mobile number", "tel-national"],
  ["email", "Email address", "email"],
  ["pincode", "Pincode", "postal-code"],
  ["addressLine1", "Delivery address", "street-address"],
  ["city", "City", "address-level2"],
  ["state", "State", "address-level1"],
  ["couponCode", "Coupon (optional)", "off"],
];
export function Payment({
  ids,
  purchase,
  paid,
}: {
  ids: string[];
  purchase?: string;
  paid?: boolean;
}) {
  const router = useRouter();
  const [summary, setSummary] = useState<Summary>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function pay(id: string, check = false) {
    setBusy(true);
    try {
      const current = await resumeGuest(id);
      if (current.link) {
        location.replace(current.link);
        return;
      }
      if (!current.session || check) {
        setNotice(
          current.error ||
            "Payment has not been confirmed yet. Please check again shortly.",
        );
        return;
      }
      const sdk = window as Window & { Razorpay?: Provider };
      if (!sdk.Razorpay)
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.nonce = getClientCspNonce() || "";
          script.onload = () => resolve();
          script.onerror = reject;
          document.head.append(script);
        });
      if (!sdk.Razorpay) throw Error();
      const widget = new sdk.Razorpay({
        ...current.session,
        theme: { color: "#6d28d9" },
        handler: async (result: {
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setNotice("Confirming your payment…");
          const verified = await resumeGuest(id, {
            paymentId: result.razorpay_payment_id,
            signature: result.razorpay_signature,
          }).catch(() => null);
          if (verified?.link) location.replace(verified.link);
          else
            setNotice(
              "We’re checking your payment. Check status before retrying.",
            );
        },
        modal: {
          ondismiss: () =>
            setNotice("Your checkout is saved. You can resume this payment."),
        },
      });
      widget.open();
    } catch {
      setNotice(
        "Could not reach payment services. Please check your connection.",
      );
    } finally {
      setBusy(false);
    }
  }
  const button =
    "w-full rounded-2xl bg-violet-700 py-4 font-semibold text-white disabled:opacity-50";
  if (purchase)
    return (
      <div className="space-y-4">
        <button
          disabled={busy}
          className={button}
          onClick={() => pay(purchase)}
        >
          {paid ? "Track your order" : "Pay securely"}
        </button>
        {!paid && (
          <button
            disabled={busy}
            className="w-full p-3 text-violet-800"
            onClick={() => pay(purchase, true)}
          >
            Check payment status
          </button>
        )}
        <p role="status">{notice}</p>
      </div>
    );
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onChange={() => setSummary(undefined)}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setNotice("");
        const data = new FormData(e.currentTarget);
        try {
          const result = await reviewGuest(ids, data, summary?.amountPaise);
          if (result.purchase) {
            router.push("/cart/guest?purchase=" + result.purchase);
            return;
          }
          if (result.summary) setSummary(result.summary);
          if (result.error) setNotice(result.error);
        } catch {
          setNotice(
            "Connection interrupted. Check your cart before trying again.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      {fields.map(([name, label, autoComplete]) => (
        <label
          key={name}
          className={
            "text-sm font-medium " +
            (name === "addressLine1" ? "sm:col-span-2" : "")
          }
        >
          {label}
          <input
            name={name}
            autoComplete={autoComplete}
            required={name !== "couponCode"}
            disabled={busy}
            type={
              name === "email" ? "email" : name === "phone" ? "tel" : "text"
            }
            inputMode={
              ["phone", "pincode"].includes(name) ? "numeric" : undefined
            }
            pattern={
              name === "phone"
                ? "[6-9][0-9]{9}"
                : name === "pincode"
                  ? "[1-9][0-9]{5}"
                  : undefined
            }
            className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-base focus:outline-violet-600"
          />
        </label>
      ))}
      <label className="sm:col-span-2 flex items-start gap-2 text-sm">
        <input className="mt-1" required name="consent" type="checkbox" />I
        agree to Flux3D using my contact details, delivery address and files to
        fulfil this order.
      </label>
      <div className="sm:col-span-2 space-y-3">
        {summary && (
          <div className="space-y-2 rounded-2xl bg-violet-50 p-5">
            {Object.entries({
              Printing: summary.subtotalPaise,
              "Bulk savings": -summary.discountPaise,
              Coupon: -summary.couponDiscountPaise,
              "Minimum adjustment": summary.minimumPaise,
              [summary.inclusive ? "GST included" : "GST"]: summary.taxPaise,
              Delivery: summary.deliveryPaise,
              "Grand total": summary.amountPaise,
            }).map(
              ([key, n]) =>
                (n !== 0 || key === "Delivery") && (
                  <div
                    className="flex justify-between last:font-bold"
                    key={key}
                  >
                    {key}
                    <span>{currency(n)}</span>
                  </div>
                ),
            )}
          </div>
        )}
        <p role="status">{notice}</p>
        <button disabled={busy} className={button}>
          {busy
            ? "Checking…"
            : summary
              ? "Continue to payment · " + currency(summary.amountPaise)
              : "Review total"}
        </button>
      </div>
    </form>
  );
}
