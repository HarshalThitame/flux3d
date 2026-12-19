"use client";
import { useEffect, useState } from "react";
import { claimStudioOrder } from "./actions";
import Link from "next/link";

type Purchase = {
  amount: number;
  orders: {
    id: string;
    order_number: string;
    material: string;
    color: string;
    quantity: number;
    status: string;
    tracking_number: string | null;
    courier_name: string | null;
  }[];
};
export default function GuestTracking() {
  const [purchase, setPurchase] = useState<Purchase>();
  const [notice, setNotice] = useState("Checking your order…");
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/quote/studio/tracking", {
      method: "POST",
      headers: { "x-studio-order": location.hash.slice(1) },
      signal: abort.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const result = await res.json();
        if (!abort.signal.aborted) {
          setPurchase(result);
          setNotice("");
        }
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setNotice(
            "This link is invalid or no longer available. Check your saved tracking link.",
          );
      });
    return () => abort.abort();
  }, []);
  async function invoice() {
    if (!purchase) return;
    try {
      const res = await fetch(
        "/api/orders/" + purchase.orders[0].id + "/invoice",
        {
          headers: { "x-studio-order": location.hash.slice(1) },
          cache: "no-store",
        },
      );
      if (!res.ok) throw Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = purchase.orders[0].order_number + ".pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      setNotice("Could not download your invoice. Please try again.");
    }
  }
  return (
    <main className="mx-auto max-w-xl px-5 py-16 text-slate-900">
      <Link href="/" className="text-lg font-bold text-violet-700">
        Flux3D
      </Link>
      <p className="my-4" role="status">
        {notice}
      </p>
      {purchase && (
        <>
          <h1 className="text-3xl font-bold">
            {purchase.orders[0]?.order_number?.startsWith("TEST-")
              ? "Test order confirmed · No shipping"
              : "Order confirmed"}
          </h1>
          <p className="my-4">Paid ₹{(purchase.amount / 100).toFixed(2)}</p>
          <section className="divide-y rounded-3xl bg-violet-50 px-6">
            {purchase.orders.map((order) => (
              <div key={order.id} className="py-5">
                <h2 className="font-bold">{order.order_number}</h2>
                <p>
                  {order.material} · {order.color} × {order.quantity}
                </p>
                <p className="capitalize">
                  {order.status.replaceAll("_", " ")}
                </p>
                {order.tracking_number && (
                  <p>
                    {order.courier_name} · {order.tracking_number}
                  </p>
                )}
              </div>
            ))}
          </section>
          <div className="mt-6 grid gap-3 print:hidden">
            <button
              className="rounded-xl bg-violet-700 p-4 font-semibold text-white"
              onClick={invoice}
            >
              Download invoice
            </button>
            <button
              className="rounded-xl border p-4"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(location.href);
                  setNotice("Tracking link copied. Keep it private.");
                } catch {
                  setNotice("Copy the link from your browser’s address bar.");
                }
              }}
            >
              Copy secure tracking link
            </button>
            <button onClick={() => window.print()}>
              Print or save confirmation
            </button>
            <p className="text-sm text-slate-600">
              Save this link to track your order on another device. Anyone with
              it can download your invoice.
            </p>
            <button
              onClick={async () => {
                const result = await claimStudioOrder(location.hash.slice(1));
                if (result === "claimed") location.replace("/my-orders");
                else
                  setNotice(
                    result === "login"
                      ? "Sign in using your verified checkout email, then return to this tab."
                      : "Check that your verified account email matches this order.",
                  );
              }}
            >
              Add to my account and disable this link
            </button>
            <Link
              target="_blank"
              rel="noopener noreferrer"
              className="text-violet-700"
              href="/login?next=%2Fmy-orders"
            >
              Sign in or create an account
            </Link>
          </div>
        </>
      )}
    </main>
  );
}
