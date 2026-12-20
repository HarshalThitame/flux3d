"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Download, X, Copy, MessageCircle } from "lucide-react";
import {
  istInput,
  orderPath,
  sources,
  type BoardRow,
} from "@/lib/admin/order-board";
import { formatMoney, formatDateTime, postProcessingLabel } from "./order-ui";
import { getAllowedOrderStatusTransitions, orderStatuses } from "@/lib/orders";

export const control =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-xs hover:border-violet-400 focus-visible:outline-2 focus-visible:outline-violet-600 disabled:opacity-50 disabled:cursor-not-allowed";
export const primary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50";
export const human = (s: string | null) =>
  s?.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase()) || "Unknown";
export function allowed(row: BoardRow) {
  const status = orderStatuses.find((s) => s === row.stage);
  return row.kind === "quote" && status && !row.test
    ? getAllowedOrderStatusTransitions(status).filter(
        (s) =>
          s !== status &&
          (s === "cancelled" || (row.paid && !row.cancel_request)),
      )
    : [];
}
export type Update = (payload: Record<string, unknown>) => Promise<void>;

export default function OrderPanel({
  row: r,
  close,
  update,
  busy,
}: {
  row: BoardRow;
  close: () => void;
  update: Update;
  busy: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const digits = r.phone?.replace(/\D/g, "");
  const canPlan =
    r.kind === "quote" &&
    r.paid &&
    !r.cancel_request &&
    !r.test &&
    ["printing", "confirmed"].includes(r.stage);
  const label = r.number || r.id;
  const input = control + " mt-1 block w-full min-w-0";
  async function submit(payload: Record<string, unknown>) {
    setNotice("");
    try {
      await update(payload);
      close();
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="panel-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="fixed inset-y-0 left-auto right-0 m-0 ml-auto h-dvh max-h-dvh w-full max-w-lg overflow-y-auto bg-white text-sm text-slate-800 shadow-2xl backdrop:bg-slate-950/35"
    >
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white px-5 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-violet-700">
              {sources[r.source]} · {formatDateTime(r.placed)}
            </p>
            <h2 id="panel-title" className="break-all text-xl font-bold">
              {label}
            </h2>
          </div>
          <button
            className={control}
            disabled={busy}
            onClick={close}
            aria-label="Close order"
          >
            <X size={17} />
          </button>
        </div>
        {notice && (
          <p
            role="status"
            className="mt-2 rounded bg-amber-50 p-2 text-amber-900"
          >
            {notice}
          </p>
        )}
      </div>
      <div className="space-y-5 p-5">
        <div>
          <div className="flex justify-between gap-3 font-semibold">
            <span>{r.customer || "Guest"}</span>
            {formatMoney(r.amount)}
          </div>
          <p className="mt-1 text-slate-600">
            {human(r.stage)} · {human(r.payment)} {r.test && "· Test order"}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {r.phone && (
              <button
                className={control + " flex items-center gap-2"}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(r.phone!);
                    setNotice("Phone copied");
                  } catch {
                    setNotice("Copy unavailable");
                  }
                }}
              >
                <Copy size={14} />
                {r.phone}
              </button>
            )}
            {digits && (
              <a
                className={control + " flex items-center gap-2"}
                href={
                  "https://wa.me/" + (digits.length === 10 ? "91" : "") + digits
                }
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={15} />
                WhatsApp
              </a>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className={primary} href={orderPath(r)}>
            Open{" "}
            {r.kind === "custom" ? "custom " : r.kind === "shop" ? "shop " : ""}
            order <ArrowUpRight size={15} />
          </a>
          {r.kind === "quote" && r.paid && r.line_ids?.[0] && (
            <a
              className={control}
              href={"/api/orders/" + r.line_ids[0] + "/invoice"}
            >
              Invoice
            </a>
          )}
        </div>
        {r.items?.length ? (
          <section>
            <h3 className="mb-2 font-bold">Print files · {r.items.length}</h3>
            {r.items.map((i) => (
              <div
                className="flex items-center gap-2 border-t border-slate-100 py-3"
                key={i.id}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {i.quantity ?? 1} × {i.file || i.material}
                  </p>
                  <p className="text-xs leading-5 text-slate-600">
                    {[
                      i.material,
                      i.color,
                      i.infill != null ? i.infill + "% infill" : null,
                      i.layer ? i.layer + " mm" : null,
                      postProcessingLabel(i.finish),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {i.file && (
                  <a
                    href={"/api/admin/orders/" + i.id + "/file"}
                    aria-label={"Download " + i.file}
                    className={control}
                  >
                    <Download size={16} />
                  </a>
                )}
              </div>
            ))}
          </section>
        ) : null}
        {canPlan && (
          <form
            className="space-y-3 rounded-xl border border-violet-100 bg-violet-50/60 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const date = (name: string) =>
                data.get(name)
                  ? new Date(data.get(name) + "+05:30").toISOString()
                  : null;
              void submit({
                plan: {
                  g: r.id,
                  expected: r.revision ?? 0,
                  machine: String(data.get("printer")).trim() || null,
                  dispatch_time: date("dispatch"),
                  finish_time: date("finish"),
                  next_stage: data.get("stage"),
                },
              });
            }}
          >
            <h3 className="font-bold">
              Production plan{" "}
              <span className="font-normal text-slate-500">
                · IST · {r.reprints ?? 0} reprints
              </span>
            </h3>
            <p className="text-xs text-slate-600">
              Internal only. Requeue a failed print to record a reprint.
              Customer status stays unchanged.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label>
                Printer
                <input
                  name="printer"
                  className={input}
                  maxLength={80}
                  defaultValue={r.printer ?? ""}
                  placeholder="Printer name"
                />
              </label>
              <label>
                Print stage
                <select
                  name="stage"
                  className={input}
                  defaultValue={
                    r.production ??
                    (r.stage === "printing" ? "running" : "queued")
                  }
                >
                  <option value="queued">Queued</option>
                  <option value="running">Running</option>
                  <option value="failed">Failed</option>
                  <option value="ready">Ready to ship</option>
                </select>
              </label>
            </div>
            <label className="block">
              Estimated finish
              <input
                type="datetime-local"
                name="finish"
                className={input}
                defaultValue={istInput(r.finish_at)}
              />
            </label>
            <label className="block">
              Dispatch deadline
              <input
                type="datetime-local"
                name="dispatch"
                className={input}
                defaultValue={istInput(r.dispatch_at)}
              />
            </label>
            <button className={primary} disabled={busy}>
              Save plan
            </button>
          </form>
        )}
        {allowed(r).length > 0 && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const status = data.get("status");
              if (
                window.confirm(
                  "Mark " +
                    label +
                    " as " +
                    status +
                    "? This may notify the customer.",
                )
              )
                void submit({
                  groupId: r.id,
                  status,
                  cancellationReason: data.get("reason"),
                });
            }}
          >
            <label className="font-semibold">
              Customer order status
              <select required name="status" className={input} defaultValue="">
                <option value="">Choose next status</option>
                {allowed(r).map((s) => (
                  <option key={s} value={s}>
                    {human(s)}
                  </option>
                ))}
              </select>
            </label>
            <input
              name="reason"
              placeholder="Cancellation reason, if applicable"
              aria-label="Cancellation reason"
              className={input}
            />
            <button disabled={busy} className={control}>
              Update status
            </button>
          </form>
        )}
        {r.kind === "quote" && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit({
                groupId: r.id,
                notes:
                  String(new FormData(e.currentTarget).get("notes")).trim() ||
                  null,
              });
            }}
          >
            <label className="font-semibold">
              Order notes
              <textarea
                name="notes"
                rows={3}
                defaultValue={r.notes ?? ""}
                className={input}
              />
            </label>
            <button disabled={busy} className={control}>
              Save notes
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
