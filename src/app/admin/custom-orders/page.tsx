"use client";
import { displayStage } from "@/lib/admin/oms-status";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Sparkles,
  PackageOpen,
} from "lucide-react";
import { OmsStatusBadge } from "@/components/admin/oms/OrderStatusBadges";
import s from "./orders.module.css";

type Order = {
  id: string;
  order_number: string;
  order_date: string;
  created_at: string;
  source: string;
  status: string;
  payment_status: string;
  total_amount: number;
  amount_due: number;
  customers: {
    full_name: string;
    phone: string | null;
    email: string | null;
  } | null;
};
const columns = [
  "Order",
  "Customer",
  "Source",
  "Total",
  "Status",
  "Order date",
] as const;
type Column = (typeof columns)[number];
const groups = {
  "All orders": () => true,
  Drafts: (o: Order) => o.status === "DRAFT",
  "In production": (o: Order) => displayStage(o.status) === "IN_PRODUCTION",
  "Payment due": (o: Order) =>
    Number(o.amount_due) > 0 &&
    !["CANCELLED", "REFUNDED", "RETURNED"].includes(o.status),
};
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
const date = (value: string, year = true) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
  });
const pageSize = 10;
function value(o: Order, key: Column) {
  switch (key) {
    case "Order":
      return o.order_number;
    case "Customer":
      return o.customers?.full_name ?? "";
    case "Total":
      return Number(o.total_amount);
    case "Source":
      return o.source;
    case "Status":
      return displayStage(o.status);
    case "Order date":
      return Date.parse(o.order_date);
  }
}
export default function CustomOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<keyof typeof groups>("All orders");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<Column>("Order date");
  const [desc, setDesc] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(
          "/api/admin/oms/orders?limit=100&offset=" + offset,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error();
        const data: { orders: Order[]; total: number } = await response.json();
        if (!Array.isArray(data.orders)) throw new Error();
        if (controller.signal.aborted) return;
        setOrders((prev) =>
          Array.from(
            new Map([...prev, ...data.orders].map((o) => [o.id, o])).values(),
          ),
        );
        setTotal(data.total);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [offset, retry]);
  const search = query.trim().toLowerCase();
  const digits = search.replace(/\D/g, "");
  const matches = orders.filter(
    (o) =>
      [
        o.order_number,
        o.source?.replaceAll("_", " "),
        o.customers?.full_name,
        o.customers?.phone,
        o.customers?.email,
      ].some((v) => v?.toLowerCase().includes(search)) ||
      (digits &&
        /^[+\d() -]+$/.test(search) &&
        o.customers?.phone?.replace(/\D/g, "").includes(digits)),
  );
  const filtered = matches.filter(groups[group]).sort((a, b) => {
    const x = value(a, sort),
      y = value(b, sort);
    return (
      (desc ? -1 : 1) *
      (typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y), "en", {
            numeric: true,
            sensitivity: "base",
          }))
    );
  });
  const start = page * pageSize;
  const more = offset + 100 < total;
  function orderBy(key: Column) {
    setDesc(key === sort ? !desc : key === "Order date" || key === "Total");
    setSort(key);
    setPage(0);
  }
  return (
    <div className={s.page}>
      <header className={s.hero}>
        <div>
          <span>Order management</span>
          <h1>
            Custom Orders<b>.</b>
          </h1>
        </div>
        <nav>
          <Link href="/admin/custom-orders/create">
            <Plus size={18} />
            Manual order
          </Link>
          <Link href="/admin/custom-orders/quick">
            <Sparkles size={18} />
            AI Quick Order
          </Link>
        </nav>
      </header>
      <section className={s.sheet} aria-label="Custom orders">
        <div className={s.bar}>
          <label>
            <Search size={18} />
            <input
              type="search"
              aria-label="Search orders"
              placeholder="Order ID, name or phone"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <div className={s.sort}>
            <select
              aria-label="Sort orders"
              value={sort}
              onChange={(e) => orderBy(e.target.value as Column)}
            >
              {columns.map((key) => (
                <option key={key}>{key}</option>
              ))}
            </select>
            <button
              aria-label="Reverse sort direction"
              onClick={() => orderBy(sort)}
            >
              {desc ? <ArrowDown /> : <ArrowUp />}
            </button>
          </div>
          {(more || error || loading) && (
            <div className={s.load} role="status">
              {error
                ? "Couldn’t load orders."
                : loading
                  ? "Loading orders…"
                  : orders.length + " of " + total + " orders loaded"}
              {!loading && (
                <button
                  onClick={() => {
                    setLoading(true);
                    setError(false);
                    if (error) setRetry(retry + 1);
                    else setOffset(offset + 100);
                  }}
                >
                  {error ? "Retry" : "Load more"}
                </button>
              )}
            </div>
          )}
        </div>
        <div className={s.tabs}>
          {(Object.keys(groups) as (keyof typeof groups)[]).map((key) => (
            <button
              key={key}
              aria-pressed={group === key}
              onClick={() => {
                setGroup(key);
                setPage(0);
              }}
            >
              {key}
              <span>{matches.filter(groups[key]).length}</span>
            </button>
          ))}
        </div>
        <div className={s.head}>
          {columns.map((key) => {
            const Icon =
              key !== sort ? ArrowUpDown : desc ? ArrowDown : ArrowUp;
            return (
              <button
                key={key}
                onClick={() => orderBy(key)}
                aria-label={
                  key +
                  (key === sort ? (desc ? ", descending" : ", ascending") : "")
                }
              >
                {key}
                <Icon size={13} />
              </button>
            );
          })}
        </div>
        {filtered.slice(start, start + pageSize).map((o) => (
          <Link
            key={o.id}
            href={"/admin/custom-orders/" + o.id}
            className={s.row}
            prefetch={false}
          >
            <strong>{o.order_number}</strong>
            <div>
              {o.customers?.full_name || "—"}
              <small>{o.customers?.phone || o.customers?.email}</small>
            </div>
            <span>
              {o.source === "whatsapp"
                ? "WhatsApp"
                : o.source?.replaceAll("_", " ")}
            </span>
            <div>
              <strong>{currency.format(o.total_amount)}</strong>
              {o.amount_due > 0 && (
                <small className={s.due}>
                  Due {currency.format(o.amount_due)}
                </small>
              )}
            </div>
            <div className={s.badges}>
              <OmsStatusBadge value={displayStage(o.status)} type="order" />
              <OmsStatusBadge
                value={o.payment_status}
                type="payment"
                size="sm"
              />
            </div>
            <div>
              {date(o.order_date)}
              <small>Created {date(o.created_at, false)}</small>
            </div>
            <ChevronRight size={17} />
          </Link>
        ))}
        {!filtered.length && !loading && !error && (
          <div className={s.empty}>
            <PackageOpen size={32} />
            <strong>
              {orders.length ? "No matching orders" : "No custom orders yet"}
            </strong>
            {orders.length ? (
              <button
                onClick={() => {
                  setQuery("");
                  setGroup("All orders");
                  setPage(0);
                }}
              >
                Clear search and filters
              </button>
            ) : (
              <Link href="/admin/custom-orders/quick">
                Create your first order
              </Link>
            )}
          </div>
        )}
        {filtered.length > 0 && (
          <footer>
            <span aria-live="polite">
              {start + 1}–{Math.min(start + pageSize, filtered.length)} of{" "}
              {filtered.length} orders
            </span>
            <button
              aria-label="Previous page"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label="Next page"
              disabled={start + pageSize >= filtered.length}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </button>
          </footer>
        )}
      </section>
    </div>
  );
}
