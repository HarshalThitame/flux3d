"use client";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";
import type { OrderPreview } from "@/app/api/admin/custom-orders/quick/route";

const blank = { product: "", details: "", quantity: null, price: null };
const primary =
  "rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white disabled:opacity-50";
const panel = "rounded-2xl bg-white border border-gray-200 p-5 space-y-4";
export default function QuickOrder() {
  const router = useRouter();
  const [draft, setDraft] = useState<OrderPreview>();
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
    <AdminShell>
      <div className="mx-auto max-w-3xl space-y-5 py-6 text-sm text-gray-800 [&_input]:mt-1 [&_input]:block [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-gray-300 [&_input]:p-2 [&_input:required:invalid]:bg-amber-50 [&_label]:block">
        <div className="flex justify-between text-indigo-700">
          <Link href="/admin/custom-orders">← Custom Orders</Link>
          <Link href="/admin/custom-orders/create">Manual entry</Link>
        </div>
        <h1 className="text-2xl font-bold">AI Quick Order</h1>
        {!draft ? (
          <fieldset disabled={busy} className={panel}>
            <label>
              WhatsApp chat or short order description
              <textarea
                className="mt-2 w-full rounded-xl border p-3"
                rows={5}
                maxLength={12000}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Rahul, Ferrari 24 inch red, 2 pcs ₹3500 each, shipping ₹150…"
              />
            </label>
            <div className="flex flex-wrap gap-3">
              <label className="cursor-pointer rounded-lg border p-3">
                + Screenshots or audio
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
              <button className="rounded-lg border p-3" onClick={record}>
                {recording ? "🔴 Stop recording" : "Record voice"}
              </button>
            </div>
            {files.map((f, i) => (
              <button
                className="block break-all text-indigo-700"
                key={i}
                onClick={() => setFiles(files.filter((_, j) => i !== j))}
              >
                {f.name} ×
              </button>
            ))}
            <p className="text-xs text-gray-500">
              Up to 5 screenshots and one recording, 4 MB combined. Selected
              content goes to OpenAI for extraction. Remove sensitive details
              first.
            </p>
            <button
              disabled={busy || recording || (!text.trim() && !files.length)}
              className={primary}
              onClick={generate}
            >
              {busy ? "Reading order…" : "Generate preview"}
            </button>
          </fieldset>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (total >= 0 && !busy) void save(draft);
            }}
          >
            <fieldset className={panel} disabled={busy}>
              <div className="flex justify-between">
                <strong>Review WhatsApp order</strong>
                <button
                  type="button"
                  className="text-indigo-700"
                  onClick={() => {
                    setDraft(undefined);
                    setError("");
                  }}
                >
                  Discard preview & edit input
                </button>
              </div>
              <details>
                <summary>Check original text and transcript</summary>
                <p className="whitespace-pre-wrap break-words">
                  {text} {transcript}
                </p>
              </details>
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
                "Delivery address · saved in internal notes",
                draft.address,
                (address) => setDraft({ ...draft, address }),
              )}
              {draft.items.map((item, index) => {
                const update = (patch: Partial<typeof item>) =>
                  setDraft({
                    ...draft,
                    items: draft.items.map((i, j) =>
                      index === j ? { ...i, ...patch } : i,
                    ),
                  });
                return (
                  <div
                    key={index}
                    className="space-y-3 rounded-xl bg-gray-50 p-4"
                  >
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
                className="text-indigo-700"
                onClick={() =>
                  setDraft({ ...draft, items: [...draft.items, blank] })
                }
              >
                + Add item
              </button>
              <div className="grid grid-cols-2 gap-3">
                {number("Shipping ₹", draft.shipping, (shipping) =>
                  setDraft({ ...draft, shipping }),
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
              <label>
                Production and delivery notes
                <textarea
                  className="w-full border rounded-lg p-2"
                  value={draft.notes}
                  onChange={(e) =>
                    setDraft({ ...draft, notes: e.target.value })
                  }
                />
              </label>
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
              <button disabled={busy || total < 0} className={primary}>
                {busy ? "Saving…" : "Confirm & save unpaid draft"}
              </button>
            </fieldset>
          </form>
        )}
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
      </div>
    </AdminShell>
  );
}
