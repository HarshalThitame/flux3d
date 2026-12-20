"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { RefreshCw } from "lucide-react";

type Preview = { status: string; courier: string; awb: string; source: string };
export function ShiprocketTracking({
  orderId,
  linked,
  onUpdate,
}: {
  orderId: string;
  linked?: {
    awb_number?: string;
    tracking_status?: string;
    tracking_checked_at?: string;
    tracking_complete?: boolean;
  };
  onUpdate: () => void;
}) {
  const [input, setInput] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const awb = (linked?.awb_number || input).trim().toUpperCase();
  const endpoint = "/api/admin/oms/orders/" + orderId + "/shipment/shiprocket";
  const activeAwb = linked?.tracking_complete
    ? ""
    : linked?.awb_number?.trim().toUpperCase() || "";
  const pending = useRef(false);
  const refresh = useCallback(async () => {
    if (!activeAwb || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awb: activeAwb, action: "refresh" }),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error();
      await onUpdate();
    } catch {
      setError(
        "Shiprocket refresh failed. Showing the last saved status. Retry below.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [activeAwb, endpoint, onUpdate]);
  useEffect(() => {
    if (!activeAwb) return;
    const initial = setTimeout(() => void refresh(), 0);
    const poll = setInterval(() => {
      if (document.visibilityState === "visible" && !pending.current)
        void onUpdate();
    }, 60000);
    return () => {
      clearTimeout(initial);
      clearInterval(poll);
    };
  }, [activeAwb, refresh, onUpdate]);
  useEffect(() => {
    if (linked || awb.length < 6) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ awb, action: "preview" }),
          signal: controller.signal,
        });
        const data = await res.json();
        if (!controller.signal.aborted) {
          if (res.ok) setPreview(data.tracking);
          else setError(data.error);
        }
      } catch {
        if (!controller.signal.aborted)
          setError("Tracking unavailable. Retry.");
      }
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [awb, endpoint, linked, retry]);
  async function link() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awb, action: "link" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error);
        return;
      }
      await onUpdate();
    } catch {
      setError("Could not confirm the update. Refresh the order.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3 border-b border-gray-200 p-4 text-sm text-gray-900">
      <strong>Shiprocket tracking</strong>
      {linked ? (
        <div>
          <p className="break-all">
            {awb} · {linked.tracking_status}
          </p>
          {linked.tracking_checked_at && (
            <p className="text-xs text-gray-500">
              Checked{" "}
              {new Date(linked.tracking_checked_at).toLocaleString("en-IN")}
            </p>
          )}
        </div>
      ) : (
        <>
          <input
            disabled={busy}
            aria-label="Shiprocket AWB"
            placeholder="Paste Shiprocket AWB"
            maxLength={50}
            className="w-full rounded-lg border p-2 font-mono"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setError("");
              setPreview(undefined);
            }}
          />
          {preview?.awb === awb ? (
            <p>
              {preview.courier} · {preview.status}{" "}
              <small>({preview.source})</small>
            </p>
          ) : awb.length >= 6 && !error ? (
            <p role="status">Checking AWB…</p>
          ) : null}
        </>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {!linked && !preview && error && (
        <button
          onClick={() => {
            setError("");
            setRetry(retry + 1);
          }}
        >
          Retry
        </button>
      )}
      {!linked?.tracking_complete && (linked || preview?.awb === awb) && (
        <button
          disabled={busy}
          className="flex items-center gap-2 rounded-lg bg-amber-400 px-3 py-2 font-semibold"
          onClick={linked ? refresh : link}
        >
          <RefreshCw size={15} />
          {busy
            ? "Checking…"
            : linked
              ? "Refresh tracking"
              : "Link AWB & sync order"}
        </button>
      )}
    </div>
  );
}
