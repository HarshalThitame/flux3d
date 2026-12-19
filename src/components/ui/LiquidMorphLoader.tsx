"use client";

import { useEffect, useState } from "react";
import { useLoadingStore } from "@/stores/loadingStore";

const EXIT_MS = 180;

export default function LiquidMorphLoader() {
  const isLoading = useLoadingStore((state) => state.isLoading);
  const message = useLoadingStore((state) => state.message);

  const [visible, setVisible] = useState(false);
  const [exiting, setExiting] = useState(false);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (isLoading) {
      setVisible(true);
      setExiting(false);
    } else if (visible) {
      setExiting(true);
      const t = setTimeout(() => setVisible(false), EXIT_MS);
      return () => clearTimeout(t);
    }
  }, [isLoading, visible]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!visible) {
    return null;
  }

  return (
    <div
      className="flux-loading"
      data-exiting={exiting}
      role="status"
      aria-live="polite"
    >
      <div className="flux-loading-panel">
        <span className="flux-spinner" aria-hidden="true" />
        <strong>Flux3D</strong>
        <span>
          {!message || message === "Navigating…" ? "Loading…" : message}
        </span>
      </div>
    </div>
  );
}
