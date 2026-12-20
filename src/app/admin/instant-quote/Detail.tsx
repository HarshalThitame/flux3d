"use client";
import dynamic from "next/dynamic";
import { useState, useRef, useEffect } from "react";
import { money, time, type Row } from "./metrics";
const Preview = dynamic(() => import("./Preview"), { ssr: false });
export default function Detail({
  row: r,
  close,
  reload,
}: {
  row: Row;
  close: () => void;
  reload: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, preview] = useState("");
  const [message, set] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function action(kind: string, data: object) {
    set("Working…");
    try {
      const res = await fetch("/api/admin/instant-quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, journey: r.id, ...data }),
      });
      if (!res.ok) throw Error();
      const body = await res.json();
      set("");
      if (kind === "note") {
        set("Follow-up saved");
        reload();
      } else if (kind === "preview") preview(body.url);
      else location.assign(body.url);
    } catch {
      set("Action unavailable. Check access or file expiry and retry.");
    }
  }
  const phone = r.phone?.replace(/\D/g, "");
  return (
    <dialog ref={dialog} onCancel={close} aria-label="Journey details">
      <header>
        <div>
          <small>
            IQ / {r.id.slice(0, 8)} · {r.status}
          </small>
          <h2>{r.name}</h2>
        </div>
        <button onClick={close}>Close ×</button>
      </header>
      <p>
        {r.email}{" "}
        {phone && (
          <a
            href={"https://wa.me/" + (phone.length === 10 ? "91" : "") + phone}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp · {r.phone}
          </a>
        )}
      </p>
      <p>
        {r.actor ?? "Unidentified visitor"} · {r.device ?? "Device unknown"}
      </p>
      <p>
        {r.selected} selected · {r.unique.length} distinct verified files ·{" "}
        {r.versions.length} saved plates · {r.quotes.length} prices
      </p>
      <h3>Originals &amp; plate previews</h3>
      {!r.versions.length && (
        <p>No verified cart files. Local selections cannot be downloaded.</p>
      )}
      {r.versions.map((v, i) => (
        <section key={v.id}>
          <button
            onClick={() =>
              action("preview", { event: v.event, version: v.id, index: 0 })
            }
          >
            View plate {i + 1} in 3D
          </button>{" "}
          {Object.values(v.model.dimensionsMm)
            .map((n) => Number(n).toFixed(1))
            .join(" × ")}{" "}
          mm
          {v.model.originals.map((f, index) => (
            <p key={index}>
              <button
                onClick={() =>
                  action("original", { event: v.event, version: v.id, index })
                }
              >
                ↓ {f.name}
              </button>{" "}
              {(f.size / 1048576).toFixed(2)} MiB
            </p>
          ))}
        </section>
      ))}
      <p role="status">{message}</p>
      {url && <Preview key={url} url={url} />}
      <h3>Price history · newest first</h3>
      {r.quotes.map((e, i) => {
        const q = e.detail;
        return (
          <details key={e.id} open={!i}>
            <summary>
              {time(e.at)} · {money(q.total)} · {q.color} / {q.finish}
            </summary>
            {q.plates?.map((p) => (
              <section key={p.job}>
                <b>
                  {p.material} · {p.printer} × {q.quantity}
                </b>
                <p>
                  {p.grams} g · {Math.round(p.seconds / 60)} min per plate ·{" "}
                  {p.layer} mm layers · {p.infill}% infill · Supports{" "}
                  {p.supports}
                </p>
                <p>{p.dimensions?.join(" × ")} mm</p>
                {Object.entries(p.price)
                  .filter(([k]) => k.endsWith("Paise"))
                  .map(([k, v]) => (
                    <p key={k}>
                      {k.replace("Paise", "").replace(/([A-Z])/g, " $1")}{" "}
                      <b>{money(v)}</b>
                    </p>
                  ))}
              </section>
            ))}
            <p>
              Subtotal {money(q.subtotal)} · Discount {money(q.discount)} · Tax{" "}
              {money(q.tax)} · Delivery {money(q.delivery)}
            </p>
          </details>
        );
      })}
      <h3>Checkout &amp; orders</h3>
      {r.sales.map((s) => (
        <p key={s.version}>
          {s.order ? (
            <a href={"/admin/orders/" + s.order}>{s.number || "Order"} ↗</a>
          ) : (
            "Cart plate"
          )}{" "}
          · {s.mode ?? "Mode unknown"} ·{" "}
          {s.paid ? "Paid" : (s.attempt ?? "No payment recorded")} · {s.status}{" "}
          {s.started && "Started " + time(s.started)}{" "}
          {s.verified && "Verified " + time(s.verified)}{" "}
          {s.amount != null && money(Math.round(s.amount * 100))}
        </p>
      ))}
      <h3>Private follow-up</h3>
      <p role="status">{message === "Follow-up saved" ? message : ""}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const due = form.get("due");
          void action("note", {
            note: form.get("note"),
            remind_at: due
              ? new Date(due + "T09:00:00+05:30").toISOString()
              : null,
          });
        }}
      >
        <textarea
          name="note"
          aria-label="Private note"
          placeholder="Add a note…"
          maxLength={2000}
          defaultValue={r.note ?? ""}
        />
        <label>
          Reminder · 9 am IST{" "}
          <input type="date" name="due" defaultValue={r.remind?.slice(0, 10)} />
        </label>{" "}
        <button>Save</button>
      </form>
      <h3>Timeline · IST</h3>
      {r.events.map((e) => (
        <p key={e.id}>
          {time(e.at)} · <b>{e.kind}</b> {e.detail.count || ""}{" "}
          {e.detail.job?.slice(0, 8)}{" "}
          {e.detail.size && Math.round(e.detail.size / 1024) + " KiB"}{" "}
          {e.detail.total && money(e.detail.total)}{" "}
          {e.detail.expires && " · Expires " + time(e.detail.expires)}
        </p>
      ))}
    </dialog>
  );
}
