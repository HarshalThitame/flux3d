"use client";
import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  Download,
  RefreshCw,
  Layers,
  Activity,
  FileBox,
  IndianRupee,
} from "lucide-react";
import { summarize, time, money, csv, type Session, type Row } from "./metrics";
import Detail from "./Detail";
import css from "./board.module.css";
const tabs = [
  "Overview",
  "Live activity",
  "Sessions",
  "Files",
  "Quotes",
  "Abandoned",
  "Customers",
  "Pricing",
  "Processing",
  "Issues",
  "Reports",
];
const api = "/api/admin/instant-quote";
const sum = (rows: Row[], value: (r: Row) => number) =>
  rows.reduce((n, r) => n + value(r), 0);
function exportRows(rows: Row[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", csv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "Flux3D-Studio.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export default function Board() {
  const [tab, change] = useState(tabs[0]);
  const [days, range] = useState(7);
  const [page, move] = useState(0);
  const [full, expand] = useState(false);
  const [search, find] = useState("");
  const [type, filter] = useState("All");
  const [tick, refresh] = useState(0);
  const [test, include] = useState(false);
  const [selected, open] = useState<Row | null>(null);
  const [data, save] = useState<{
    rows: Session[];
    now: number;
    more: boolean;
  } | null>(null);
  const [error, report] = useState("");
  const [worker, pulse] = useState<{
    online: boolean;
    busy: boolean;
    queue: number;
  } | null>(null);
  const polling = tab === "Live activity" || tab === "Processing";
  useEffect(() => {
    const ctrl = new AbortController();
    let timer: number;
    async function load() {
      try {
        const now = Date.now();
        const until = new Date(now).toISOString();
        const since = new Date(now - days * 86400000).toISOString();
        const result: Session[] = [];
        let more = false;
        let cursor = full && !polling ? 0 : page;
        do {
          const res = await fetch(
            api +
              "?" +
              new URLSearchParams({ since, until, page: String(cursor++) }),
            { signal: ctrl.signal, cache: "no-store" },
          );
          if (!res.ok)
            throw Error(
              res.status === 403
                ? "Owner access required."
                : "Could not load Studio activity. Check the database migration and retry.",
            );
          const rows: Session[] = await res.json();
          result.push(...rows.slice(0, 100));
          more = rows.length > 100;
        } while (more && full && !polling && !ctrl.signal.aborted);
        if (ctrl.signal.aborted) return;
        save({ rows: result, more, now });
        report("");
        if (tab === "Processing") {
          const status = await fetch(api + "?worker=1", {
            signal: ctrl.signal,
          });
          pulse(status.ok ? await status.json() : null);
        }
      } catch (e) {
        if (!ctrl.signal.aborted)
          report(e instanceof Error ? e.message : "Refresh failed");
      } finally {
        if (polling && !ctrl.signal.aborted)
          timer = window.setTimeout(load, 10000);
      }
    }
    void load();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [days, tick, page, polling, tab, full]);
  const rows = (data?.rows ?? [])
    .map((r) => summarize(r, data!.now))
    .filter(
      (r) =>
        (test || !r.test) &&
        (type === "All" ||
          (type === "Account"
            ? r.actor && !r.actor.startsWith("guest:")
            : !r.actor || r.actor.startsWith("guest:"))) &&
        [
          r.name,
          r.actor,
          r.email,
          r.id,
          r.status,
          r.phone,
          r.materials,
          ...r.files.map((f) => f.name),
          ...r.sales.map((s) => s.number),
        ]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    );
  const quoted = rows.filter((r) => r.quote);
  const paid = rows.filter((r) => r.live.length);
  const abandoned = rows.filter((r) => r.abandoned);
  const issues = rows.filter((r) => r.failed || r.errors.length);
  const due = rows.filter((r) => r.remind && Date.parse(r.remind) <= data!.now);
  const jobs = rows.flatMap((r) =>
    r.events.filter((e) => e.detail.job).map((e) => ({ r, e })),
  );
  const people = new Map<string, Row[]>();
  for (const row of rows) {
    const k = row.actor ?? row.id;
    people.set(k, [...(people.get(k) ?? []), row]);
  }
  const visible =
    tab === "Live activity"
      ? rows.filter((r) => r.active)
      : tab === "Abandoned"
        ? abandoned
        : tab === "Issues"
          ? issues
          : tab === "Quotes" || tab === "Pricing"
            ? quoted
            : rows;
  const stages: [string, number][] = [
    ["Selected files", rows.filter((r) => r.selected).length],
    ["Received price", quoted.length],
    ["Saved cart", rows.filter((r) => r.versions.length).length],
    ["Checkout", rows.filter((r) => r.sales.some((s) => s.started)).length],
    ["Live payment", paid.length],
  ];
  const cards = [
    { label: "Journeys", value: rows.length, icon: Activity, to: "Sessions" },
    {
      label: "Distinct files¹",
      value: sum(rows, (r) => r.unique.length),
      icon: FileBox,
      to: "Files",
    },
    {
      label: "Latest quotes",
      value: money(sum(quoted, (r) => r.quote?.total ?? 0)),
      icon: Layers,
      to: "Quotes",
    },
    {
      label: "Paid · live",
      value: money(sum(paid, (r) => r.revenue)),
      icon: IndianRupee,
      to: "Reports",
    },
  ];
  return (
    <main className={css.board}>
      <header>
        <div>
          <small>FLUX3D / STUDIO OPERATIONS</small>
          <h1>Instant Quote</h1>
          <p>
            {data
              ? "Updated " + time(data.now) + " IST"
              : "Waiting for activity"}{" "}
            {polling && " · Refreshes every 10s"}
          </p>
        </div>
        <div className={css.tools}>
          <select
            aria-label="Time range"
            value={days}
            onChange={(e) => {
              range(+e.target.value);
              move(0);
              save(null);
            }}
          >
            {[1, 7, 30, 90, 365].map((n) => (
              <option value={n} key={n}>
                Last {n === 1 ? "24 hours" : n + " days"}
              </option>
            ))}
          </select>
          <button aria-label="Refresh" onClick={() => refresh(tick + 1)}>
            <RefreshCw size={16} />
          </button>
          <button className={css.dark} onClick={() => exportRows(visible)}>
            <Download size={16} /> Export sessions
          </button>
        </div>
      </header>
      <nav>
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              move(0);
              change(t);
              if (t === "Processing" || t === "Live activity") {
                expand(false);
                save(null);
              }
            }}
          >
            {t}
          </button>
        ))}
        <a href="/admin/settings/instant-quote">Settings ↗</a>
      </nav>
      <div className={css.tools}>
        <input
          type="search"
          placeholder="Search customers, files, materials, IDs…"
          aria-label="Search journeys"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <select
          value={type}
          aria-label="Identity"
          onChange={(e) => filter(e.target.value)}
        >
          <option value="All">All visitors</option>
          <option>Account</option>
          <option>Guest</option>
        </select>
        <label>
          <input
            type="checkbox"
            checked={test}
            onChange={(e) => include(e.target.checked)}
          />{" "}
          Include test checkouts
        </label>
      </div>
      {error && (
        <p role="alert">
          {error} {data && "Showing previous results."}
        </p>
      )}
      {!data && !error && <p>Loading Studio activity…</p>}
      {data && (
        <>
          {(page > 0 || data.more) && (
            <p>
              Showing page {page + 1}. Filters, totals and exports cover these
              {data.rows.length} journeys only.{" "}
              {!polling && (
                <button
                  onClick={() => {
                    move(0);
                    expand(true);
                    save(null);
                  }}
                >
                  Load all for this range
                </button>
              )}{" "}
              <button disabled={!page} onClick={() => move(page - 1)}>
                Previous
              </button>{" "}
              <button disabled={!data.more} onClick={() => move(page + 1)}>
                Next
              </button>
            </p>
          )}
          {["Overview", "Reports"].includes(tab) && (
            <>
              <div className={css.cards}>
                {cards.map((c) => (
                  <button key={c.label} onClick={() => change(c.to)}>
                    <c.icon size={19} />
                    {c.label}
                    <strong>{c.value}</strong>
                  </button>
                ))}
              </div>
              <p>
                {sum(
                  rows,
                  (r) =>
                    r.events.filter((e) => e.kind === "Slice queued").length,
                )}{" "}
                plate uploads · {sum(rows, (r) => r.selected)} local selections
                · {sum(rows, (r) => r.versions.length)} cart plates
              </p>
              <p>
                ¹ Verified originals counted once per journey by file content.
                Local selections are separate.
              </p>
              <div className={css.split}>
                <section>
                  <h3>Journey milestones</h3>
                  {stages.map(([label, n]) => (
                    <div key={label} className={css.bar}>
                      <span>{label}</span>
                      <progress value={n} max={rows.length || 1} />
                      <b>{n}</b>
                    </div>
                  ))}
                </section>
                <section>
                  <h3>Needs attention</h3>
                  <button onClick={() => change("Abandoned")}>
                    {abandoned.length} abandoned ·{" "}
                    {money(sum(abandoned, (r) => r.quote?.total ?? 0))} quoted{" "}
                    <ArrowUpRight size={14} />
                  </button>
                  <button onClick={() => change("Issues")}>
                    {issues.length} journeys with errors{" "}
                    <ArrowUpRight size={14} />
                  </button>
                  <p>{due.length} reminders due</p>
                  {due.map((r) => (
                    <button key={r.id} onClick={() => open(r)}>
                      {r.name}
                    </button>
                  ))}
                </section>
              </div>
            </>
          )}
          {tab === "Processing" && (
            <section>
              <h3>Slicing worker</h3>
              {worker
                ? (worker.online
                    ? worker.busy
                      ? "Online · Busy"
                      : "Online · Idle"
                    : "Offline") +
                  " · " +
                  worker.queue +
                  " pending inputs"
                : "Worker status unavailable"}
            </section>
          )}
          {tab === "Reports" && (
            <section>
              <h3>Daily activity · IST</h3>
              <p>
                Grouped by last Studio interaction. Paid totals follow each
                journey.
              </p>
              <div className={css.table}>
                <table>
                  <thead>
                    <tr>
                      {[
                        "Day",
                        "Journeys",
                        "Priced",
                        "Live paid journeys",
                        "Paid amount",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(
                      Object.groupBy(rows, (r) =>
                        new Date(r.last).toLocaleDateString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        }),
                      ),
                    ).map(([day, group]) => {
                      const daily = group ?? [];
                      return (
                        <tr key={day}>
                          <td>{day}</td>
                          <td>{daily.length}</td>
                          <td>{daily.filter((r) => r.quote).length}</td>
                          <td>{daily.filter((r) => r.live.length).length}</td>
                          <td>{money(sum(daily, (r) => r.revenue))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <h3>Quoted manufacturing demand</h3>
              {[
                ...new Set(
                  quoted.flatMap((r) => r.plates.map((p) => p.material)),
                ),
              ].map((m) => {
                const units = quoted.flatMap((r) =>
                  r.plates
                    .filter((p) => p.material === m)
                    .map((p) => ({ p, n: r.quote?.quantity ?? 1 })),
                );
                return (
                  <p key={m}>
                    {m} ·{" "}
                    {(
                      units.reduce((s, { p, n }) => s + p.grams * n, 0) / 1000
                    ).toFixed(2)}{" "}
                    kg ·{" "}
                    {(
                      units.reduce((s, { p, n }) => s + p.seconds * n, 0) / 3600
                    ).toFixed(1)}{" "}
                    machine hours
                  </p>
                );
              })}
              <p>
                Latest quote per journey. Live paid amounts are gross verified
                plate totals before refunds. Unknown payment modes excluded.
              </p>
            </section>
          )}
          {tab === "Pricing" && (
            <p>
              Estimated margin uses the pricing engine’s cost including markup
              and overhead, less bulk discounts. Actual production costs are
              unavailable.
            </p>
          )}
          {tab === "Abandoned" && (
            <p>
              Quoted journeys inactive for 24 hours without a recorded payment
              or unresolved final failure. Open a journey to save a follow-up.
            </p>
          )}
          {tab === "Live activity" && (
            <p>
              Activity recorded in the last five minutes. An open browser is not
              guaranteed.
            </p>
          )}
          <section className={css.table}>
            <h3>{tab === "Overview" ? "Recent journeys" : tab}</h3>
            {tab === "Files" ? (
              <Grid
                labels={[
                  "Original",
                  "Size",
                  "Customer",
                  "Plate",
                  "Last activity",
                ]}
                lines={rows.flatMap((r) =>
                  r.files.map((f) => ({
                    r,
                    c: [
                      f.name,
                      (f.size / 1048576).toFixed(2) + " MiB",
                      r.name,
                      f.version.slice(0, 8),
                      time(r.latest),
                    ],
                  })),
                )}
                open={open}
              />
            ) : tab === "Customers" ? (
              <Grid
                labels={[
                  "Identity",
                  "Journeys",
                  "Verified files",
                  "Quoted",
                  "Paid live",
                ]}
                lines={[...people.values()].map((group) => ({
                  r: group[0],
                  c: [
                    group[0].name,
                    group.length,
                    sum(group, (r) => r.unique.length),
                    money(sum(group, (r) => r.quote?.total ?? 0)),
                    money(sum(group, (r) => r.revenue)),
                  ],
                }))}
                open={open}
              />
            ) : tab === "Processing" ? (
              <Grid
                labels={["Job", "Customer", "Event", "Input", "Time"]}
                lines={jobs.map(({ e, r }) => ({
                  r,
                  c: [
                    e.detail.job!.slice(0, 8),
                    r.name,
                    e.kind,
                    e.detail.size
                      ? Math.round(e.detail.size / 1024) + " KiB"
                      : "—",
                    time(e.at),
                  ],
                }))}
                open={open}
              />
            ) : tab === "Pricing" ? (
              <Grid
                labels={[
                  "Customer",
                  "Pre-tax",
                  "Discount",
                  "Modelled cost",
                  "Est. margin",
                  "Total",
                ]}
                lines={quoted.map((r) => ({
                  r,
                  c: [
                    r.name,
                    money(r.quote?.subtotal),
                    money(r.quote?.discount),
                    money(r.cost),
                    money(r.margin),
                    money(r.quote?.total),
                  ],
                }))}
                open={open}
              />
            ) : (
              <Grid
                labels={[
                  "Customer",
                  "Journey",
                  "Selected / verified",
                  "Material",
                  "Latest quote",
                  tab === "Issues" ? "Issue" : "Status",
                  "Activity · IST",
                ]}
                lines={visible.map((r) => ({
                  r,
                  c: [
                    r.name,
                    r.id.slice(0, 8),
                    r.selected + " / " + r.unique.length,
                    r.materials || "—",
                    money(r.quote?.total),
                    tab === "Issues"
                      ? r.failed
                        ? "Payment failed"
                        : (r.errors[0]?.kind ?? "—")
                      : r.status,
                    time(r.latest),
                  ],
                }))}
                open={open}
              />
            )}
          </section>
        </>
      )}
      {selected && (
        <Detail
          row={selected}
          close={() => open(null)}
          reload={() => refresh(tick + 1)}
        />
      )}
    </main>
  );
}
function Grid({
  labels,
  lines,
  open,
}: {
  labels: string[];
  lines: { r: Row; c: (string | number)[] }[];
  open: (r: Row) => void;
}) {
  const [limit, show] = useState(50);
  return lines.length ? (
    <>
      <table>
        <thead>
          <tr>
            {labels.map((l) => (
              <th key={l}>{l}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.slice(0, limit).map(({ r, c }, i) => (
            <tr key={r.id + i} onClick={() => open(r)}>
              {c.map((v, j) => (
                <td key={j}>{j === 0 ? <button>{v} ↗</button> : v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {lines.length > limit && (
        <button onClick={() => show(limit + 50)}>
          Show more · {lines.length - limit} remaining
        </button>
      )}
    </>
  ) : (
    <p>No matching records in this view.</p>
  );
}
