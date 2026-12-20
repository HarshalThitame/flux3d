export type Plate = {
  job: string;
  material: string;
  printer: string;
  grams: number;
  seconds: number;
  infill: string;
  layer: number;
  supports: string;
  dimensions: number[];
  price: Record<string, number>;
};
export type Version = {
  id: string;
  model: {
    dimensionsMm: { x: number; y: number; z: number };
    originals: { name: string; size: number; digest: string }[];
  };
};
export type Activity = {
  id: number;
  kind: string;
  at: string;
  actor: string | null;
  detail: {
    device?: string;
    count?: number;
    size?: number;
    job?: string;
    expires?: string;
    versions?: Version[];
    plates?: Plate[];
    quantity?: number;
    color?: string;
    finish?: string;
    total?: number;
    subtotal?: number;
    discount?: number;
    tax?: number;
    delivery?: number;
  };
};
type Sale = {
  version: string;
  order: string | null;
  status: string;
  number: string;
  paid: boolean;
  test: boolean;
  mode: string | null;
  amount: number;
  started: string | null;
  verified: string | null;
  attempt: string;
  name: string;
  phone: string;
};
export type Session = {
  id: string;
  last: string;
  events: Activity[];
  name: string | null;
  email: string | null;
  note: string | null;
  remind: string | null;
  sales: Sale[];
};
export function summarize(row: Session, now: number) {
  const events = row.events.filter((e) => !e.kind.startsWith("Owner "));
  const actor = events.find((e) => e.actor)?.actor;
  const quotes = events.filter((e) => e.kind === "Quoted");
  const quote = quotes[0]?.detail;
  const plates = quote?.plates ?? [];
  const versions = events.flatMap((e) =>
    (e.detail.versions ?? []).map((v) => ({ ...v, event: e.id })),
  );
  const files = versions.flatMap((v) =>
    v.model.originals.map((f, index) => ({
      ...f,
      index,
      version: v.id,
      event: v.event,
    })),
  );
  const unique = [...new Map(files.map((f) => [f.digest, f])).values()];
  const sales = row.sales;
  const contact = sales.find((s) => s.name);
  const paid = sales.filter((s) => s.paid);
  const test = sales.some((s) => s.test || s.mode === "test");
  const live = paid.filter((s) => !s.test && s.mode === "live");
  const revenue = live.reduce(
    (n, s) => n + Math.round(Number(s.amount) * 100),
    0,
  );
  const latest = Math.max(
    Date.parse(row.last),
    ...sales.map((s) => Date.parse(s.verified || s.started || row.last)),
  );
  const age = now - latest;
  const errors = events.filter((e) => e.kind.endsWith("failed"));
  const failed = sales.some((s) => s.attempt === "failed") && !paid.length;
  const abandoned =
    !!quote &&
    !paid.length &&
    !failed &&
    age >= 86400000 &&
    !events[0]?.kind.endsWith("failed");
  const status = paid.length
    ? test
      ? "Test paid"
      : live.length
        ? "Paid"
        : "Paid · mode unknown"
    : failed
      ? "Payment failed"
      : abandoned
        ? "Abandoned"
        : sales.some((s) => s.started)
          ? "Checkout"
          : (events[0]?.kind ?? "Unknown");
  const name =
    row.name ||
    contact?.name ||
    (actor?.startsWith("guest:")
      ? "Guest " + actor.slice(6, 12)
      : actor
        ? "Account " + actor.slice(0, 6)
        : "Visitor " + row.id.slice(0, 6));
  const selected = events.reduce(
    (n, e) => n + (e.kind === "Selected" ? (e.detail.count ?? 0) : 0),
    0,
  );
  const cost = plates.reduce((n, p) => n + p.price.costPaise, 0);
  const margin = (quote?.subtotal ?? 0) - (quote?.discount ?? 0) - cost;
  const materials = [...new Set(plates.map((p) => p.material))].join(", ");
  return {
    ...row,
    actor,
    name,
    phone: contact?.phone,
    selected,
    unique,
    files,
    versions,
    quotes,
    quote,
    plates,
    materials,
    cost,
    margin,
    test,
    live,
    revenue,
    errors,
    failed,
    abandoned,
    status,
    active: age < 300000,
    latest,
    device: events.find((e) => e.detail.device)?.detail.device,
  };
}
export type Row = ReturnType<typeof summarize>;
export const money = (n?: number) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
        minimumFractionDigits: 0,
      }).format(n / 100);
export const time = (s: string | number) =>
  new Date(s).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
export function csv(rows: Row[]) {
  return [
    [
      "Session",
      "Last activity IST",
      "Customer",
      "Selected",
      "Distinct verified",
      "Materials",
      "Latest quote INR",
      "Live paid INR",
      "Status",
    ],
    ...rows.map((r) => [
      r.id,
      time(r.latest),
      r.name,
      r.selected,
      r.unique.length,
      r.materials,
      r.quote ? (r.quote.total ?? 0) / 100 : "",
      r.revenue / 100,
      r.status,
    ]),
  ]
    .map((line) =>
      line
        .map((cell) => {
          const s = String(cell);
          return (
            '"' +
            (/^\s*[=+@-]/.test(s) ? "'" : "") +
            s.replaceAll('"', '""') +
            '"'
          );
        })
        .join(","),
    )
    .join("\r\n");
}
