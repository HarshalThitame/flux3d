"use client";
import { useState } from "react";
import Link from "next/link";
import {
  bulk,
  settle,
  pricePlate,
  printers,
  finishes,
  settingsSchema,
  type StudioSettings,
  type Plate,
} from "@/lib/quote/studio-pricing";
import type { QuoteMaterial } from "@/lib/quote/types";

type Material = Pick<
  QuoteMaterial,
  "name" | "id" | "pricePerGram" | "machineRate" | "difficultyFactor"
>;
const money = (n: number) =>
  (n / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const box =
  "rounded-2xl bg-white p-5 shadow-sm border border-slate-200 space-y-4";
const button =
  "rounded-xl bg-indigo-50 px-4 py-2 font-semibold text-indigo-800 hover:bg-indigo-100";
function NumberField({
  label,
  value,
  change,
  step = "0.01",
}: {
  label: string;
  value: number;
  change: (v: number) => void;
  step?: string;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        step={step}
        min="0"
        required
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
    </label>
  );
}
export default function Editor({
  initial,
  revision,
  materials,
}: {
  initial: StudioSettings;
  revision: string;
  materials: Material[];
}) {
  const [s, set] = useState(initial);
  const [updated, setUpdated] = useState(revision);
  const [message, status] = useState("");
  const [saving, save] = useState(false);
  const [sample, simulate] = useState<{
    printer: Plate["printer"];
    material: string;
    finish: Plate["finish"];
    grams: number;
    minutes: number;
    quantity: number;
    away: boolean;
  }>({
    printer: "A1",
    material: materials[0].id,
    finish: "none",
    grams: 100,
    minutes: 300,
    quantity: 1,
    away: false,
  });
  const o = s.studio_options;
  const change = (patch: Partial<StudioSettings>) => {
    set({ ...s, ...patch });
    status("Unsaved changes");
  };
  const option = (patch: Partial<typeof o>) =>
    change({ studio_options: { ...o, ...patch } });
  const tiers = s.cart_discount_tiers;
  const overrides = o.overrides;
  const field = (key: keyof StudioSettings, label: string) => (
    <NumberField
      label={label}
      value={Number(s[key])}
      change={(v) => change({ [key]: v })}
    />
  );
  const checked = settingsSchema.safeParse(s);
  const selected = materials.find((m) => m.id === sample.material)!;
  function preview() {
    if (!checked.success) return <p>{checked.error.issues[0].message}</p>;
    try {
      const q = pricePlate(
        {
          ...sample,
          materialId: selected.id,
          rate: selected.pricePerGram,
          machine: selected.machineRate,
          difficulty: selected.difficultyFactor,
          seconds: Math.round(sample.minutes * 60),
        },
        s,
      );
      const t = bulk(q.priceBeforeTaxPaise, s);
      const a = settle(
        q.priceBeforeTaxPaise - t.discount,
        s,
        sample.away ? "other" : "",
      );
      const rows = {
        "Material + markup": q.materialPaise,
        ["Machine · ₹" + q.hourly + "/h"]: q.machinePaise,
        Setup: q.setupPaise,
        Finishing: q.postProcessingPaise,
        Overhead: q.overheadPaise,
        Margin: q.marginPaise,
        "Bulk savings": -t.discount,
        Minimum: a.minimum,
        [a.inclusive ? "GST included" : "GST added"]: a.tax,
        "Est. delivery": a.delivery,
      };
      return (
        <div className="space-y-2 tabular-nums">
          {q.hourly === 0 && (
            <p className="text-amber-300">
              No machine charge for this selection.
            </p>
          )}
          {Object.entries(rows).map(([label, n]) => (
            <div key={label} className="flex justify-between gap-3">
              <span>{label}</span>
              <span>{money(n)}</span>
            </div>
          ))}
          <div className="border-t border-white/25 pt-4 text-3xl font-semibold">
            {money(a.total)}
          </div>
          <span>Estimated customer total</span>
        </div>
      );
    } catch {
      return <p>Check the sample values.</p>;
    }
  }
  async function submit() {
    if (!checked.success || saving) return;
    save(true);
    try {
      const res = await fetch("/api/admin/settings/instant-quote", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: s, updated }),
      });
      const result = await res.json();
      if (!res.ok) {
        status(result.error);
        return;
      }
      set(result.settings);
      setUpdated(result.updated);
      status("Pricing saved");
    } catch {
      status("Save failed. Check your connection.");
    } finally {
      save(false);
    }
  }
  return (
    <div className="mx-auto max-w-6xl space-y-6 text-sm text-slate-800 [&_h2]:text-lg [&_h2]:font-semibold [&_input:not([type=checkbox])]:mt-1 [&_input:not([type=checkbox])]:block [&_input:not([type=checkbox])]:w-full [&_input:not([type=checkbox])]:rounded-lg [&_input:not([type=checkbox])]:border [&_input:not([type=checkbox])]:p-2 [&_select]:mt-1 [&_select]:block [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:p-2 [&_select]:bg-white [&_select]:text-slate-900">
      <Link href="/admin/settings">← Settings</Link>
      <h1 className="text-3xl font-bold tracking-tight">
        Instant Quote pricing
      </h1>
      <p>
        Production percentages, finishing, discounts, tax and delivery use
        shared business settings. Printer overrides and setup charges apply to
        Studio only.
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_340px]">
        <form
          className="min-w-0 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <fieldset disabled={saving} className="min-w-0 space-y-5">
            <section className={box}>
              <h2>Production</h2>
              <div className="grid grid-cols-2 gap-4">
                {field("material_markup_percent", "Material markup %")}
                {field("overhead_percent", "Overhead %")}
                {field("margin_percentage", "Additive margin %")}
                {field("minimum_order_value", "Order floor ₹")}
                <NumberField
                  label="Plate setup ₹"
                  value={o.setup}
                  change={(setup) => option({ setup })}
                />
                <NumberField
                  label="Machine floor per plate ₹"
                  value={o.minimumMachine}
                  change={(minimumMachine) => option({ minimumMachine })}
                />
                <NumberField
                  label="Validity · hours (1–168)"
                  step="1"
                  value={o.validityHours}
                  change={(validityHours) => option({ validityHours })}
                />
                {finishes.slice(1).map((f) => (
                  <NumberField
                    key={f}
                    label={f + " × difficulty"}
                    step="0.001"
                    value={s.post_processing_multipliers[f]}
                    change={(v) =>
                      change({
                        post_processing_multipliers: {
                          ...s.post_processing_multipliers,
                          [f]: v,
                        },
                      })
                    }
                  />
                ))}
              </div>
            </section>
            <section className={box}>
              <h2>Machine rates</h2>
              <label>
                <input
                  type="checkbox"
                  checked={o.machineEnabled}
                  onChange={(e) => option({ machineEnabled: e.target.checked })}
                />{" "}
                Charge for actual print time
              </label>
              <p>
                Material override → printer default →{" "}
                <Link className="underline" href="/admin/materials">
                  material rate
                </Link>
              </p>
              {materials.map((m) => (
                <div
                  className="flex justify-between border-b border-slate-100 pb-2"
                  key={m.id}
                >
                  <strong>{m.name}</strong>
                  <span>₹{m.pricePerGram}/g</span>
                  <span className={m.machineRate ? "" : "text-amber-700"}>
                    {m.machineRate
                      ? "₹" + m.machineRate + "/h"
                      : "₹0/h · review"}
                  </span>
                </div>
              ))}
              {overrides.map((r, i) => {
                const patch = (v: Partial<typeof r>) =>
                  option({
                    overrides: overrides.map((a, j) =>
                      j === i ? { ...a, ...v } : a,
                    ),
                  });
                return (
                  <div
                    className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                    key={i}
                  >
                    <label>
                      Printer
                      <select
                        value={r.printer}
                        onChange={(e) =>
                          patch({ printer: e.target.value as Plate["printer"] })
                        }
                      >
                        {printers.map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Material
                      <select
                        value={r.material}
                        onChange={(e) => patch({ material: e.target.value })}
                      >
                        <option value="">Default</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <NumberField
                      label="₹/hour"
                      value={r.rate}
                      change={(rate) => patch({ rate })}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        option({
                          overrides: overrides.filter((_, j) => i !== j),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
              <button
                className={button}
                type="button"
                onClick={() =>
                  option({
                    overrides: [
                      ...overrides,
                      { printer: "A1", material: "", rate: 0 },
                    ],
                  })
                }
              >
                + Rate override
              </button>
            </section>
            <section className={box}>
              <h2>Bulk savings</h2>
              <label>
                <input
                  type="checkbox"
                  checked={s.cart_discount_enabled}
                  onChange={(e) =>
                    change({ cart_discount_enabled: e.target.checked })
                  }
                />{" "}
                Apply the highest eligible tier once
              </label>
              {tiers.map((t, i) => (
                <div key={i} className="grid grid-cols-3 gap-3">
                  <NumberField
                    label="From ₹"
                    value={t.minCartValue}
                    change={(v) =>
                      change({
                        cart_discount_tiers: tiers.map((a, j) =>
                          i === j ? { ...a, minCartValue: v } : a,
                        ),
                      })
                    }
                  />
                  <NumberField
                    label="Discount %"
                    value={t.discountPercent}
                    change={(v) =>
                      change({
                        cart_discount_tiers: tiers.map((a, j) =>
                          i === j ? { ...a, discountPercent: v } : a,
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      change({
                        cart_discount_tiers: tiers.filter((_, j) => i !== j),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                className={button}
                type="button"
                onClick={() =>
                  change({
                    cart_discount_tiers: [
                      ...tiers,
                      { minCartValue: 0, discountPercent: 0 },
                    ],
                  })
                }
              >
                + Tier
              </button>
            </section>
            <section className={box}>
              <h2>GST and delivery</h2>
              <p>Business state · {s.state || "Set in Business settings"}</p>
              <label>
                <input
                  type="checkbox"
                  checked={s.gst_enabled}
                  onChange={(e) => change({ gst_enabled: e.target.checked })}
                />{" "}
                GST enabled
              </label>
              <label className="ml-4">
                <input
                  type="checkbox"
                  checked={s.gst_inclusive_pricing}
                  onChange={(e) =>
                    change({ gst_inclusive_pricing: e.target.checked })
                  }
                />{" "}
                Inclusive
              </label>
              <div className="grid grid-cols-2 gap-4">
                {field("cgst_percent", "CGST %")}
                {field("sgst_percent", "SGST %")}
                <NumberField
                  label="Studio IGST %"
                  value={o.igst}
                  change={(igst) => option({ igst })}
                />
                {field("default_delivery_charge", "Default delivery ₹")}
                {field("delivery_charge_threshold", "Free from ₹")}
              </div>
              <Link href="/admin/settings" className="underline">
                Regional rules
              </Link>{" "}
              ·{" "}
              <Link href="/admin/settings/business" className="underline">
                SAC / HSN and business profile
              </Link>
            </section>
            <p role="status">
              {checked.success ? message : checked.error.issues[0].message}
            </p>
            <button
              className="rounded-xl bg-indigo-700 px-6 py-3 font-semibold text-white disabled:opacity-50"
              disabled={!checked.success || saving}
            >
              {saving ? "Saving…" : "Save pricing"}
            </button>
          </fieldset>
        </form>
        <aside className="space-y-4 rounded-2xl bg-[#101d40] p-5 text-white lg:sticky lg:top-8">
          <h2>Live simulator</h2>
          <p className="text-indigo-100">
            Preview unsaved rules on a sample plate.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label>
              Printer
              <select
                value={sample.printer}
                onChange={(e) =>
                  simulate({
                    ...sample,
                    printer: e.target.value as Plate["printer"],
                  })
                }
              >
                {printers.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              Material
              <select
                value={sample.material}
                onChange={(e) =>
                  simulate({ ...sample, material: e.target.value })
                }
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            {(["grams", "minutes", "quantity"] as const).map((k) => (
              <NumberField
                key={k}
                label={k}
                value={sample[k]}
                change={(v) => simulate({ ...sample, [k]: v })}
              />
            ))}
            <label>
              Finish
              <select
                value={sample.finish}
                onChange={(e) =>
                  simulate({
                    ...sample,
                    finish: e.target.value as Plate["finish"],
                  })
                }
              >
                {finishes.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            <input
              type="checkbox"
              checked={sample.away}
              onChange={(e) => simulate({ ...sample, away: e.target.checked })}
            />{" "}
            Interstate
          </label>
          {preview()}
          <Link href="/admin/quote-studio" className="block text-indigo-200">
            Open Studio ↗
          </Link>
        </aside>
      </div>
    </div>
  );
}
