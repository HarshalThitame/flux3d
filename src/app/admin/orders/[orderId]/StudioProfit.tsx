"use client";
import { useEffect, useState } from "react";
import {
  costFields,
  costLabels,
  costSummary,
  costsSchema,
} from "@/lib/admin/studio-costs";
import { studioCosts } from "./cost-actions";

const money = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });

export default function StudioProfit({ groupId }: { groupId: string }) {
  const [report, setReport] =
    useState<Awaited<ReturnType<typeof studioCosts>>>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    studioCosts(groupId)
      .then((value) => {
        if (active) setReport(value);
      })
      .catch(() => {
        if (active) setMessage("Unable to load costs. Refresh to retry.");
      });
    return () => {
      active = false;
    };
  }, [groupId]);
  if (!report)
    return (
      <p className="text-sm text-slate-500">
        {message ||
          (report === null
            ? "Profit unavailable for unpaid, refunded or unreconciled orders."
            : "Loading costs…")}
      </p>
    );
  const summary = report.costs && costSummary(report.revenue, report.costs);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const parsed = costsSchema.safeParse(
          Object.fromEntries(
            costFields.map((k) => {
              const v = String(form.get(k) ?? "");
              return [
                k,
                /^\d+(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : NaN,
              ];
            }),
          ),
        );
        if (!parsed.success)
          return setMessage(
            "Enter each cost in rupees with up to two decimal places.",
          );
        setBusy(true);
        try {
          const updated = await studioCosts(groupId, parsed.data);
          setReport(updated);
          setMessage(
            updated ? "Costs saved." : "Check the payment and refund status.",
          );
        } catch {
          setMessage("Could not confirm save. Refresh before retrying.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="rounded-xl bg-slate-50 p-4 text-sm">
        <div className="flex justify-between">
          <span>Revenue excluding GST</span>
          <b>{money(report.revenue)}</b>
        </div>
        <p className="text-xs text-slate-500">
          Collected {money(report.gross)} · GST {money(report.tax)}
        </p>
        {summary && (
          <>
            <div className="mt-3 flex justify-between">
              <span>Recorded costs</span>
              <b>{money(summary.total)}</b>
            </div>
            <div
              className={
                "flex justify-between font-semibold " +
                (summary.profit < 0 ? "text-rose-700" : "text-emerald-700")
              }
            >
              <span>Order {summary.profit < 0 ? "loss" : "profit"}</span>
              <span>{money(Math.abs(summary.profit))}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Based on costs saved{" "}
              {new Date(report.at!).toLocaleString("en-IN")}
            </p>
          </>
        )}
      </div>
      <p className="text-sm text-slate-500">
        Enter actual costs in ₹ for all plates together. Include overhead once.
        Enter 0 for unused categories.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {costFields.map((k) => (
          <label key={k} className="text-sm font-medium">
            {costLabels[k]}
            <input
              required
              name={k}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              disabled={busy}
              defaultValue={
                report.costs ? (report.costs[k] / 100).toFixed(2) : ""
              }
              className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </label>
        ))}
      </div>
      <button
        disabled={busy}
        className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Saving…" : "Save actual costs"}
      </button>
      <p role="status" className="text-sm text-slate-600">
        {message}
      </p>
    </form>
  );
}
