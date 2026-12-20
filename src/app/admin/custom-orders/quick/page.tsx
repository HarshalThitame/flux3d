"use client";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./quick.module.css";
import {
  ArrowLeft,
  ArrowUpRight,
  Paperclip,
  Mic,
  Square,
  X,
  LoaderCircle,
  PencilLine,
  MessageSquareText,
} from "lucide-react";
import type { OrderPreview } from "@/app/api/admin/custom-orders/quick/route";

const blank = { product: "", details: "", quantity: null, price: null };
const primary = styles.primary;
const panel = styles.panel;
export default function QuickOrder() {
  const router = useRouter();
  const [draft, setDraft] = useState<OrderPreview>();
  const [reviewed, setReviewed] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [transcript, setTranscript] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const [recording, setRecording] = useState(false);
  useEffect(
    () => () => {
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  async function record() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    setError("");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mic = new MediaRecorder(stream);
      recorder.current = mic;
      const chunks: Blob[] = [];
      mic.ondataavailable = (e) => chunks.push(e.data);
      mic.onstop = () => {
        mic.stream.getTracks().forEach((t) => t.stop());
        const mp4 = mic.mimeType.includes("mp4");
        setFiles((prev) => [
          ...prev.filter((f) => !f.type.startsWith("audio/")),
          new File(chunks, mp4 ? "voice.m4a" : "voice.webm", {
            type: mp4 ? "audio/mp4" : "audio/webm",
          }),
        ]);
        setRecording(false);
      };
      mic.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setError("Allow microphone access on HTTPS or upload a voice file.");
    }
  }
  async function generate() {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("text", text);
      files.forEach((f) => form.append("media", f));
      const res = await fetch("/api/admin/custom-orders/quick", {
        method: "POST",
        body: form,
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error);
        return;
      }
      const next: OrderPreview = body.draft;
      if (!next.items.length) next.items = [blank];
      setTranscript(body.transcript);
      setReviewed(false);
      setDraft(next);
    } catch {
      setError("Could not generate preview. Check connection and file size.");
    } finally {
      setBusy(false);
    }
  }
  const total = draft
    ? draft.items.reduce((s, i) => s + (i.quantity ?? 0) * (i.price ?? 0), 0) +
      (draft.shipping ?? 0) +
      (draft.tax ?? 0) -
      (draft.discount ?? 0)
    : 0;
  async function save(d: OrderPreview) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/oms/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: d.name.trim(),
          customerPhone: d.phone.trim(),
          source: "whatsapp",
          items: d.items.map((i) => ({
            productName: i.product.trim(),
            description: i.details,
            quantity: i.quantity,
            unitPrice: i.price,
          })),
          shippingCost: d.shipping ?? 0,
          discount: d.discount ?? 0,
          tax: d.tax ?? 0,
          internalNotes: [
            d.recipient && "Delivery recipient: " + d.recipient,
            d.address && "Delivery address: " + d.address,
            d.notes,
            d.advance != null && "Unverified advance claim: ₹" + d.advance,
          ]
            .filter(Boolean)
            .join("\n"),
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.order?.id) throw new Error();
      router.push("/admin/custom-orders/" + body.order.id);
    } catch {
      setError(
        "Save could not be confirmed. Check Custom Orders before retrying.",
      );
      setBusy(false);
    }
  }
  function field(
    label: string,
    value: string,
    change: (v: string) => void,
    required = false,
  ) {
    return (
      <label>
        {label}
        <input
          required={required}
          pattern={required ? ".*\\S.*" : undefined}
          value={value}
          onChange={(e) => change(e.target.value)}
        />
      </label>
    );
  }
  function number(
    label: string,
    value: number | null,
    change: (v: number | null) => void,
    required = false,
  ) {
    const qty = label === "Quantity";
    return (
      <label>
        {label}
        <input
          type="number"
          required={required}
          min={qty ? 1 : 0}
          step={qty ? 1 : 0.01}
          placeholder={required ? "Required" : "—"}
          value={value ?? ""}
          onChange={(e) =>
            change(e.target.value === "" ? null : Number(e.target.value))
          }
        />
      </label>
    );
  }
  return (
    <div className={styles.page}>
      <nav>
        <Link href="/admin/custom-orders">
          <ArrowLeft size={16} />
          Custom Orders
        </Link>
        <Link href="/admin/custom-orders/create">
          <PencilLine size={16} />
          Manual entry
        </Link>
      </nav>
      <div className={draft ? styles.review : styles.stage}>
        <header>
          <span className={styles.kicker}>WhatsApp orders</span>
          <h1>
            {draft ? "Review order" : "AI Quick Order"}
            <span>.</span>
          </h1>
          <p>
            {draft
              ? "Check the customer, items and pricing before saving."
              : "Paste a chat, attach screenshots or record a voice note. Review the details before you save."}
          </p>
        </header>
        {!draft ? (
          <fieldset disabled={busy} className={panel}>
            <label className={styles.compose}>
              <strong>
                <MessageSquareText size={21} />
                Order details
              </strong>
              <textarea
                rows={6}
                maxLength={12000}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste WhatsApp messages or type a short order…&#10;&#10;Example: Rahul, 2 red Ferrari prints, 24 inches, ₹3,500 each, ₹150 shipping."
              />
            </label>
            <div className={styles.tools}>
              <label>
                <Paperclip size={17} />
                Attach files
                <input
                  className="sr-only"
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,audio/mp4,audio/mpeg,audio/webm,audio/wav,.m4a"
                  onChange={(e) => {
                    setFiles([...files, ...Array.from(e.target.files ?? [])]);
                    e.target.value = "";
                  }}
                />
              </label>
              <button data-recording={recording} onClick={record}>
                {recording ? (
                  <>
                    <Square size={15} />
                    Stop recording
                  </>
                ) : (
                  <>
                    <Mic size={17} />
                    Record voice
                  </>
                )}
              </button>
            </div>
            {files.map((f, i) => (
              <button
                className={styles.file}
                aria-label={"Remove " + f.name}
                key={i}
                onClick={() => setFiles(files.filter((_, j) => i !== j))}
              >
                {f.name}
                <X size={15} />
              </button>
            ))}
            <p>Up to 5 screenshots and 1 recording · 4 MB total</p>
            <button
              disabled={busy || recording || (!text.trim() && !files.length)}
              className={primary}
              onClick={generate}
            >
              {busy ? (
                <>
                  Reading order…
                  <LoaderCircle className="animate-spin" />
                </>
              ) : (
                <>
                  Generate preview
                  <ArrowUpRight />
                </>
              )}
            </button>
            <p>OpenAI processes your input. Remove sensitive details first.</p>
          </fieldset>
        ) : (
          <form
            className={styles.grid}
            onSubmit={(e) => {
              e.preventDefault();
              if (total >= 0 && !busy && (!draft.warnings.length || reviewed))
                void save(draft);
            }}
          >
            <fieldset className={panel} disabled={busy}>
              <div className="flex flex-wrap justify-between gap-2">
                <strong>Customer details</strong>
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    setDraft(undefined);
                    setError("");
                  }}
                >
                  Discard & edit input
                </button>
              </div>
              {(text || transcript) && (
                <details open={draft.warnings.length > 0}>
                  <summary>Check original text and transcript</summary>
                  <p className="whitespace-pre-wrap break-words">
                    {text} {transcript}
                  </p>
                </details>
              )}
              {draft.warnings.map((w, i) => (
                <p
                  key={i}
                  className="rounded-lg bg-amber-50 p-3 text-amber-900"
                >
                  {w}
                </p>
              ))}
              <div className="grid gap-3 sm:grid-cols-2">
                {field(
                  "Customer",
                  draft.name,
                  (name) => setDraft({ ...draft, name }),
                  true,
                )}
                {field(
                  "Phone",
                  draft.phone,
                  (phone) => setDraft({ ...draft, phone }),
                  true,
                )}
              </div>
              <p className="text-xs">
                Check the number carefully. An exact phone match uses the
                existing customer.
              </p>
              {field(
                "Delivery recipient · saved in internal notes",
                draft.recipient,
                (recipient) => setDraft({ ...draft, recipient }),
              )}
              {field(
                "Delivery address · saved in internal notes",
                draft.address,
                (address) => setDraft({ ...draft, address }),
              )}
              <h2>Items ({draft.items.length})</h2>
              {draft.items.map((item, index) => {
                const update = (patch: Partial<typeof item>) =>
                  setDraft({
                    ...draft,
                    items: draft.items.map((i, j) =>
                      index === j ? { ...i, ...patch } : i,
                    ),
                  });
                return (
                  <div key={index} className={styles.item}>
                    {field(
                      "Product",
                      item.product,
                      (product) => update({ product }),
                      true,
                    )}
                    {field(
                      "Size, colour and specifications",
                      item.details,
                      (details) => update({ details }),
                    )}
                    <div className="grid grid-cols-2 gap-3">
                      {number(
                        "Quantity",
                        item.quantity,
                        (quantity) => update({ quantity }),
                        true,
                      )}
                      {number(
                        "Unit price ₹",
                        item.price,
                        (price) => update({ price }),
                        true,
                      )}
                    </div>
                    {draft.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            items: draft.items.filter((_, j) => index !== j),
                          })
                        }
                      >
                        Remove item
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                className="underline"
                onClick={() =>
                  setDraft({ ...draft, items: [...draft.items, blank] })
                }
              >
                + Add item
              </button>
              <label>
                Production and delivery notes
                <textarea
                  rows={3}
                  value={draft.notes}
                  onChange={(e) =>
                    setDraft({ ...draft, notes: e.target.value })
                  }
                />
              </label>
            </fieldset>
            <fieldset className={panel} disabled={busy}>
              <h2>Pricing</h2>
              {draft.quotedSubtotal !== undefined && (
                <div className="rounded-xl bg-amber-50 p-3">
                  Quoted products ₹{draft.quotedSubtotal} · Total ₹
                  {draft.quotedTotal}
                  {draft.items.length === 1 &&
                    draft.items[0].quantity === null && (
                      <button
                        type="button"
                        className="mt-2 block underline"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            items: [
                              {
                                ...draft.items[0],
                                quantity: 1,
                                price: draft.quotedSubtotal ?? null,
                              },
                            ],
                          })
                        }
                      >
                        Use ₹{draft.quotedSubtotal} for one item
                      </button>
                    )}
                  {draft.items.every(
                    (i) => i.price !== null && i.quantity !== null,
                  ) &&
                    total.toFixed(2) !== draft.quotedTotal?.toFixed(2) && (
                      <p role="alert">
                        Your total differs from the quote. Check the amounts.
                      </p>
                    )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                {number(
                  "Shipping ₹",
                  draft.shipping,
                  (shipping) => setDraft({ ...draft, shipping }),
                  draft.shippingNeedsReview,
                )}
                {number("Discount ₹", draft.discount, (discount) =>
                  setDraft({ ...draft, discount }),
                )}
                {number("Tax ₹", draft.tax, (tax) =>
                  setDraft({ ...draft, tax }),
                )}
                {number("Unverified advance ₹", draft.advance, (advance) =>
                  setDraft({ ...draft, advance }),
                )}
              </div>
              <strong className="block text-xl">
                {draft.items.some(
                  (i) => i.quantity === null || i.price === null,
                )
                  ? "Complete quantity and pricing"
                  : total < 0
                    ? "Check discount"
                    : "Total ₹" + total.toFixed(2)}
              </strong>
              <p>
                Blank charges count as zero. Advance is saved as a note only.
                Verify payment separately.
              </p>
              {draft.warnings.length > 0 && (
                <label className="text-sm">
                  <input
                    type="checkbox"
                    checked={reviewed}
                    onChange={(e) => setReviewed(e.target.checked)}
                  />{" "}
                  I checked the warnings against the original order.
                </label>
              )}
              <button
                disabled={
                  busy || total < 0 || (!!draft.warnings.length && !reviewed)
                }
                className={primary}
              >
                {busy ? "Saving…" : "Confirm & save unpaid draft"}
              </button>
            </fieldset>
          </form>
        )}
      </div>
      {error && (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      )}
    </div>
  );
}
