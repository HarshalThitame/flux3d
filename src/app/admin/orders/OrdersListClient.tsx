"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  ListFilter,
  Plus,
  RefreshCw,
  Search,
  PackageOpen,
  Printer,
  Clock3,
  Wallet,
  ChartColumn,
  TriangleAlert,
  Bookmark,
} from "lucide-react";
import {
  boardFilter,
  istRange,
  orderPath,
  queues,
  sorts,
  sources,
  type Board,
  type BoardFilter,
  type BoardRow,
} from "@/lib/admin/order-board";
import OrderPanel, {
  allowed,
  control,
  human,
  primary,
  type Update,
} from "./OrderPanel";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  POST_PROCESSING_LEVELS,
  postProcessingLabel,
} from "./order-ui";
import { useOrdersRealtime } from "./useOrdersRealtime";
import AdminOrdersLoading from "./loading";

const api = "/api/admin/orders";
const savedKey = "flux3d.order-view.v1";
const key = (r: BoardRow) => r.kind + "/" + r.id;
const clean = (v: Record<string, string | undefined>) =>
  new URLSearchParams(
    Object.entries(v).filter((p): p is [string, string] => Boolean(p[1])),
  );
const options = (values: Record<string, string>) =>
  Object.entries(values).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ));
const statusList = [
  "pending_review",
  "pending",
  "draft",
  "placed",
  "confirmed",
  "printing",
  "in_production",
  "processing",
  "packing",
  "packed",
  "shipped",
  "delivering",
  "out_for_delivery",
  "delivered",
  "completed",
  "cancelled",
  "returned",
  "refunded",
];
const paymentList = [
  "pending",
  "created",
  "unpaid",
  "authorized",
  "paid",
  "captured",
  "partially_paid",
  "failed",
  "cancelled",
  "partially_refunded",
  "refunded",
  "disputed",
];
async function failure(res: Response) {
  const message = (await res.json().catch(() => null))?.error;
  return new Error(
    res.status === 401
      ? "Session expired. Sign in again."
      : res.status === 429
        ? "Too many requests. Retry in a minute."
        : message || "Request failed. Please retry.",
  );
}
function SearchBox({
  initial,
  commit,
}: {
  initial: string;
  commit: (value: string) => void;
}) {
  const [value, set] = useState(initial);
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    set(initial);
  }
  useEffect(() => {
    if (value.trim() === initial) return;
    const timer = setTimeout(() => commit(value.trim()), 350);
    return () => clearTimeout(timer);
  }, [value, initial, commit]);
  return (
    <label className="relative min-w-0 flex-1">
      <Search className="absolute left-3 top-3 text-slate-400" size={16} />
      <input
        type="search"
        maxLength={150}
        className={control + " h-10 w-full pl-9"}
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder="Search orders"
        aria-label="Search orders"
      />
    </label>
  );
}
export default function OrdersListClient() {
  const params = useSearchParams() ?? new URLSearchParams();
  const query = params.toString();
  const current = Object.fromEntries(params);
  const page = Math.max(1, Math.floor(Number(params.get("page")) || 1));
  const limit =
    [25, 50, 100].find((n) => String(n) === params.get("limit")) ?? 25;
  const [result, setResult] = useState<{ query: string; data: Board }>();
  const board = result?.query === query ? result.data : undefined;
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, refresh] = useState(0);
  const [panel, setPanel] = useState<BoardRow>();
  const [selected, select] = useState<string[]>([]);
  const [filters, showFilters] = useState(false);
  const [format, setFormat] = useState("xlsx");
  const timer = useRef<number | undefined>(undefined);
  const { status } = useOrdersRealtime(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => refresh((n) => n + 1), 700);
  });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const controller = new AbortController();
    const search = new URLSearchParams(query);
    search.set("board", "1");
    search.set("page", String(page));
    search.set("limit", String(limit));
    async function read() {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(api + "?" + search, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) throw await failure(res);
        const data: Board = await res.json();
        if (controller.signal.aborted) return;
        const last = Math.max(1, Math.ceil(data.total / limit));
        if (page > last) {
          search.delete("board");
          search.set("page", String(last));
          window.history.replaceState(null, "", "?" + search);
          return;
        }
        setResult({ query, data });
        select((ids) =>
          ids.filter((id) => data.rows.some((r) => key(r) === id)),
        );
      } catch (e) {
        if (!controller.signal.aborted)
          setError((e as Error).message || "Could not refresh orders.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    const start = setTimeout(read, 0);
    return () => {
      clearTimeout(start);
      controller.abort();
    };
  }, [query, revision, page, limit]);
  function change(patch: Record<string, string | undefined>, reset = false) {
    const next = clean({
      ...(reset ? {} : current),
      page: undefined,
      ...patch,
    });
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (next.size ? "?" + next : ""),
    );
    select([]);
    setNotice("");
  }
  const rows = board?.rows ?? [];
  const chosen = rows.filter((r) => selected.includes(key(r)));
  const allChecked = rows.length > 0 && chosen.length === rows.length;
  const update: Update = async (payload) => {
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch(api, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw await failure(res);
      const { result } = await res.json();
      setNotice(
        result
          ? result.updatedCount +
              " updated · " +
              result.failedCount +
              " failed. " +
              result.updates
                .filter((u: { updated: boolean }) => !u.updated)
                .map(
                  (u: { groupId: string; error: string }) =>
                    (chosen.find((c) => c.id === u.groupId)?.number ??
                      u.groupId) +
                    " — " +
                    u.error,
                )
                .join(" ")
          : "Changes saved.",
      );
      select([]);
      refresh((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };
  async function download() {
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch(api + "/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          filter: { source: "all", ...current },
          groupIds: chosen.length ? chosen.map((r) => r.id) : undefined,
        }),
      });
      if (!res.ok) throw await failure(res);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await res.blob());
      link.download = "flux3d-orders-" + istRange(1).dateTo + "." + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function saveView(load: boolean) {
    try {
      if (load) {
        const raw = localStorage.getItem(savedKey);
        if (!raw) {
          setNotice("Save a view first.");
          return;
        }
        change(boardFilter.parse(JSON.parse(raw)), true);
      } else {
        const f: BoardFilter = boardFilter.parse(current);
        delete f.query;
        localStorage.setItem(savedKey, JSON.stringify(f));
        setNotice("Filters saved on this device. Search text is excluded.");
      }
    } catch {
      setNotice(
        "Unable to access saved filters. Check dates and browser storage.",
      );
    }
  }
  const count = (k: string) => board?.counts?.[k] ?? 0;
  const extra = [
    "status",
    "paymentStatus",
    "customer",
    "postProcessing",
    "material",
    "dateFrom",
    "dateTo",
  ].filter((k) => current[k]);
  const disabled = busy || loading || !!error || !board;
  const filter = (name: string, title: string, values: string[]) => (
    <select
      aria-label={title}
      className={control + " min-w-0"}
      value={current[name] ?? ""}
      onChange={(e) => change({ [name]: e.target.value })}
    >
      <option value="">{title}</option>
      {Array.from(new Set([...values, current[name]]))
        .filter(Boolean)
        .map((v) => (
          <option key={v} value={v}>
            {name === "postProcessing" ? postProcessingLabel(v) : human(v)}
          </option>
        ))}
    </select>
  );
  return (
    <div className="@container min-h-screen min-w-0 bg-slate-50 px-3 py-5 text-sm text-slate-900 sm:px-6 sm:py-7">
      <div className="mx-auto max-w-[1560px] space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight">Orders</h1>
              <span className="flex items-center gap-1.5 text-xs text-slate-600">
                <span
                  className={
                    "size-2 rounded-full " +
                    (error
                      ? "bg-red-500"
                      : loading
                        ? "bg-amber-400"
                        : "bg-emerald-500")
                  }
                />
                {error
                  ? "Offline"
                  : loading
                    ? "Updating"
                    : status === "live"
                      ? "Connected"
                      : "Auto refresh"}
              </span>
              <button
                aria-label="Refresh orders"
                disabled={loading}
                onClick={() => refresh((n) => n + 1)}
              >
                <RefreshCw
                  size={14}
                  className={loading ? "animate-spin" : ""}
                />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Order intake, production and dispatch · IST
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className={control}
              aria-label="Export format"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
            >
              {options({ xlsx: "Excel", csv: "CSV", pdf: "PDF" })}
            </select>
            <button
              className={control + " flex items-center gap-2"}
              disabled={disabled || !rows.length}
              onClick={download}
            >
              <Download size={15} />
              Export{chosen.length ? " (" + chosen.length + ")" : ""}
            </button>
            <Link className={primary} href="/admin/custom-orders/create">
              <Plus size={16} />
              New order
            </Link>
          </div>
        </header>
        <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              className={control}
              aria-label="Order source"
              value={current.source || "all"}
              onChange={(e) => change({ source: e.target.value })}
            >
              {options(sources)}
            </select>
            <div className="flex flex-wrap gap-1">
              {[1, 7, 30].map((days) => {
                const range = istRange(days);
                return (
                  <button
                    key={days}
                    className={
                      "rounded-lg px-3 py-2 text-xs font-semibold " +
                      (current.dateFrom === range.dateFrom &&
                      current.dateTo === range.dateTo
                        ? "bg-violet-100 text-violet-800"
                        : "text-slate-600 hover:bg-slate-100")
                    }
                    onClick={() => change(range)}
                  >
                    {days === 1 ? "Today" : days + " days"}
                  </button>
                );
              })}
              <button
                className={control + " flex items-center gap-2"}
                onClick={() => showFilters(!filters)}
                aria-expanded={filters}
              >
                <ListFilter size={15} />
                Filters {extra.length || ""}
              </button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <SearchBox
              initial={current.query ?? ""}
              commit={(value) => change({ query: value })}
            />
            <select
              aria-label="Sort orders"
              className={control + " max-w-[43%]"}
              value={current.sort || "newest"}
              onChange={(e) => change({ sort: e.target.value })}
            >
              {options(sorts)}
            </select>
          </div>
          {filters && (
            <div className="mt-3 grid grid-cols-2 gap-3 @2xl:grid-cols-4">
              {filter("status", "Order status", statusList)}
              {filter("paymentStatus", "Payment", paymentList)}
              {filter("customer", "Customer", ["guest", "registered"])}
              {filter("material", "Quote material", board?.materials ?? [])}
              {filter("postProcessing", "Quote finish", [
                ...POST_PROCESSING_LEVELS,
              ])}
              {["dateFrom", "dateTo"].map((k) => (
                <label key={k} className="text-xs text-slate-600">
                  {k === "dateFrom" ? "Placed from" : "Placed through"}
                  <input
                    type="date"
                    className={control + " block w-full"}
                    value={current[k] || ""}
                    onChange={(e) => change({ [k]: e.target.value })}
                  />
                </label>
              ))}
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-violet-700">
                <button
                  onClick={() => saveView(false)}
                  className="flex items-center gap-1"
                >
                  <Bookmark size={13} />
                  Save view
                </button>
                <button onClick={() => saveView(true)}>Load view</button>
              </div>
            </div>
          )}
          {query && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              {extra.map((k) => (
                <button
                  key={k}
                  className="rounded bg-slate-100 px-2 py-1"
                  onClick={() => change({ [k]: undefined })}
                >
                  {k === "dateFrom"
                    ? "From "
                    : k === "dateTo"
                      ? "Through "
                      : ""}
                  {human(current[k])} ×
                </button>
              ))}
              <button
                onClick={() => change({}, true)}
                className="font-semibold text-violet-700"
              >
                Reset view
              </button>
            </div>
          )}
        </section>
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"
          >
            {error} {board && "Showing last successful results."}{" "}
            <button
              className="font-bold underline"
              onClick={() => refresh((n) => n + 1)}
            >
              Retry
            </button>
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="break-words rounded-xl bg-violet-100 p-3 text-violet-900"
          >
            {notice}{" "}
            <button className="underline" onClick={() => setNotice("")}>
              Dismiss
            </button>
          </div>
        )}
        {!board && !error && <AdminOrdersLoading />}
        {board && (
          <>
            <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
              <div className="rounded-2xl bg-slate-950 p-3 @2xl:p-4 text-white">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Wallet size={15} />
                  Net receipts
                </div>
                <p className="mt-2 break-words text-xl font-bold tabular-nums">
                  {formatMoney(board.revenue)}
                </p>
                <p className="mt-1 hidden @2xl:block text-xs text-slate-300">
                  Current queue · after refunds
                </p>
              </div>
              {(
                [
                  [
                    "attention",
                    "Action required",
                    ChartColumn,
                    TriangleAlert,
                    "text-amber-700",
                  ],
                  ["late", "Overdue", Clock3, "text-rose-700"],
                  ["production", "Production", Printer, "text-violet-700"],
                ] as const
              ).map(([k, title, Icon, tint]) => (
                <button
                  key={k}
                  onClick={() =>
                    change({ queue: current.queue === k ? undefined : k })
                  }
                  className={
                    "rounded-2xl border bg-white p-3 @2xl:p-4 text-left shadow-xs hover:border-violet-400 " +
                    (current.queue === k
                      ? "border-violet-600"
                      : "border-slate-200")
                  }
                >
                  <span
                    className={
                      "flex items-center gap-2 text-xs font-semibold " + tint
                    }
                  >
                    <Icon size={15} />
                    {title}
                  </span>
                  <span className="mt-2 block text-xl font-bold tabular-nums">
                    {count(k)}
                  </span>
                  <span className="mt-1 hidden @2xl:block text-xs text-slate-500">
                    {k === "attention"
                      ? "Review flagged orders"
                      : k === "late"
                        ? "Print or dispatch"
                        : "Orders in progress"}
                  </span>
                </button>
              ))}
            </div>
            <details className="group rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
              <summary className="flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
                <ChartColumn size={16} className="text-violet-700" />
                Source performance and printer workload
                <span className="ml-auto group-open:hidden">+</span>
                <span className="ml-auto hidden group-open:block">−</span>
              </summary>
              <div className="mt-4 grid gap-6 @3xl:grid-cols-2">
                <div>
                  <h3 className="mb-2 font-semibold">Orders in this queue</h3>
                  {Object.entries(board.bySource ?? {}).map(([source, s]) => (
                    <div key={source} className="py-2">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span>
                          {sources[source as BoardRow["source"]]} · {s.orders}{" "}
                          orders
                        </span>
                        <span>
                          {s.attention} flagged · {formatMoney(s.receipts)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-violet-600"
                          style={{
                            width: (s.orders / board.total) * 100 + "%",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  {!board.bySource && <p>No matching orders.</p>}
                </div>
                <div>
                  <h3 className="mb-2 font-semibold">
                    Paid quote workload · full estimates
                  </h3>
                  {board.load?.map((m) => (
                    <div
                      key={JSON.stringify(m.printer)}
                      className="flex flex-wrap justify-between gap-2 border-t border-slate-100 py-2"
                    >
                      <strong className="break-all">
                        {m.printer || "Unassigned"}
                      </strong>
                      <span>
                        {m.orders} orders · {formatNumber(m.hours, 1)} h{" "}
                        {m.grams != null
                          ? " · " + formatNumber(m.grams, 1) + " g"
                          : ""}{" "}
                        · {m.failed} failed
                      </span>
                    </div>
                  ))}
                  {!board.load && (
                    <p>No active paid quote jobs in this view.</p>
                  )}
                </div>
              </div>
            </details>
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <select
                className={control + " m-3 w-[calc(100%-1.5rem)] @2xl:hidden"}
                aria-label="Order queue"
                value={current.queue || "all"}
                onChange={(e) => change({ queue: e.target.value })}
              >
                {Object.entries(queues).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label} ({count(k)})
                  </option>
                ))}
              </select>
              <div className="hidden @2xl:flex flex-wrap gap-1 border-b border-slate-100 p-3">
                {Object.entries(queues).map(([k, label]) => (
                  <button
                    key={k}
                    aria-pressed={(current.queue || "all") === k}
                    onClick={() =>
                      change({ queue: k === "all" ? undefined : k })
                    }
                    className="rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 aria-pressed:bg-violet-100 aria-pressed:text-violet-900"
                  >
                    {label}{" "}
                    <span className="ml-1 tabular-nums opacity-70">
                      {count(k)}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-violet-700"
                    checked={allChecked}
                    disabled={disabled || !rows.length}
                    onChange={() => select(allChecked ? [] : rows.map(key))}
                  />
                  {chosen.length
                    ? chosen.length + " selected"
                    : board.total + " orders"}
                </label>
                <span>
                  {formatNumber(board.hours, 1)} h estimated · paid production
                  in this view
                </span>
              </div>
              {chosen.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 bg-violet-50 p-3">
                  <button className={control} onClick={() => select([])}>
                    Clear selection
                  </button>
                  {["confirmed", "printing", "shipped", "delivered"]
                    .filter((s) =>
                      chosen.every((r) => allowed(r).some((v) => v === s)),
                    )
                    .map((s) => (
                      <button
                        key={s}
                        className={primary}
                        disabled={disabled}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Mark " +
                                chosen.length +
                                " orders as " +
                                s +
                                "? Customers may be notified.",
                            )
                          )
                            void update({
                              batch: true,
                              status: s,
                              groupIds: chosen.map((r) => r.id),
                            }).catch((e) => setNotice(e.message));
                        }}
                      >
                        Mark {s}
                      </button>
                    ))}
                  <span className="text-xs text-slate-600">
                    Bulk changes require the same next step for every selected
                    quote.
                  </span>
                </div>
              )}
              {!rows.length && (
                <div className="space-y-3 p-10 text-center">
                  <PackageOpen className="mx-auto text-slate-400" />
                  <p>No orders match this view.</p>
                  <button className={control} onClick={() => change({}, true)}>
                    Clear filters
                  </button>
                </div>
              )}
              {rows.length > 0 && (
                <div
                  aria-hidden="true"
                  className="hidden @4xl:grid grid-cols-[1fr_1.15fr_1.2fr_1fr_1.2fr] gap-3 pl-11 pr-16 py-2 text-xs font-medium text-slate-500 border-b border-slate-100"
                >
                  <span>Order / source</span>
                  <span>Customer</span>
                  <span>Production</span>
                  <span>Amount</span>
                  <span>Status</span>
                </div>
              )}
              <ul className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <li
                    key={key(r)}
                    className="flex items-start gap-3 px-4 py-4 hover:bg-violet-50/40"
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={selected.includes(key(r))}
                      aria-label={"Select " + (r.number || r.id)}
                      className="mt-1 size-4 shrink-0 accent-violet-700"
                      onChange={() =>
                        select((ids) =>
                          ids.includes(key(r))
                            ? ids.filter((id) => id !== key(r))
                            : [...ids, key(r)],
                        )
                      }
                    />
                    <button
                      disabled={!!error || busy}
                      className="grid min-w-0 flex-1 grid-cols-2 gap-3 text-left @4xl:grid-cols-[1fr_1.15fr_1.2fr_1fr_1.2fr]"
                      onClick={() => setPanel(r)}
                    >
                      <span className="min-w-0">
                        <strong className="block truncate text-violet-800">
                          {r.number || r.id}
                        </strong>
                        <span className="mt-1 block text-xs text-slate-500">
                          {sources[r.source]}
                          {r.test ? " · TEST" : ""}
                          <br />
                          {formatDate(r.placed)}
                        </span>
                      </span>
                      <span className="min-w-0">
                        <strong className="block truncate font-semibold">
                          {r.customer || "Guest"}
                        </strong>
                        <span className="text-xs text-slate-500">
                          {r.phone || "No phone"}
                        </span>
                      </span>
                      <span className="min-w-0 text-xs leading-5 text-slate-600">
                        <span className="block truncate font-semibold text-slate-800">
                          {r.items
                            ? r.items.length +
                              (r.items.length === 1
                                ? " file · "
                                : " files · ") +
                              r.materials?.join(", ")
                            : r.kind === "custom"
                              ? "Custom order"
                              : "Shop order"}
                        </span>
                        {r.printer || r.production
                          ? [r.printer, human(r.production)]
                              .filter(Boolean)
                              .join(" · ")
                          : r.tracking || ""}
                        {r.hours ? (
                          <span className="block">
                            {formatNumber(r.hours, 1)} h{" "}
                            {r.grams != null
                              ? " · " + formatNumber(r.grams, 1) + " g"
                              : ""}
                          </span>
                        ) : null}
                        {r.dispatch_at && (
                          <span className="block">
                            Dispatch {formatDateTime(r.dispatch_at)}
                          </span>
                        )}
                      </span>
                      <span className="min-w-0">
                        <strong className="block break-words tabular-nums">
                          {formatMoney(r.amount)}
                        </strong>
                        <span
                          className={
                            "text-xs font-medium " +
                            (r.paid ? "text-emerald-700" : "text-slate-600")
                          }
                        >
                          {human(r.payment)}
                        </span>
                      </span>
                      <span className="col-span-2 flex flex-wrap items-start gap-1.5 @4xl:col-span-1 @4xl:flex-col">
                        <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold">
                          {human(r.stage)}
                        </span>
                        {r.alerts.map((a) => (
                          <span
                            key={a}
                            className={
                              "text-xs font-medium " +
                              (/overdue|failed/i.test(a)
                                ? "text-red-700"
                                : "text-amber-800")
                            }
                          >
                            {a}
                          </span>
                        ))}
                      </span>
                    </button>
                    <a
                      href={orderPath(r)}
                      className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:text-violet-700"
                      aria-label={"Open order " + (r.number || r.id)}
                    >
                      <ArrowUpRight size={15} />
                    </a>
                  </li>
                ))}
              </ul>
              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4 text-xs">
                <label>
                  Per page{" "}
                  <select
                    className={control}
                    value={limit}
                    onChange={(e) => change({ limit: e.target.value })}
                  >
                    {[25, 50, 100].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center gap-3">
                  <button
                    className={control}
                    aria-label="Previous page"
                    disabled={page <= 1 || disabled}
                    onClick={() => change({ page: String(page - 1) })}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  Page {page} of {Math.max(1, Math.ceil(board.total / limit))}
                  <button
                    className={control}
                    aria-label="Next page"
                    disabled={page * limit >= board.total || disabled}
                    onClick={() => change({ page: String(page + 1) })}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </footer>
            </section>
            <p className="text-xs leading-5 text-slate-500">
              Queues overlap. Counts use the filters above. Net receipts exclude
              cancelled, returned, refunded and test orders. Production hours
              use quote estimates. Select an order for details.
            </p>
          </>
        )}
      </div>
      {panel && (
        <OrderPanel
          row={panel}
          update={update}
          busy={busy}
          close={() => setPanel(undefined)}
        />
      )}
    </div>
  );
}
