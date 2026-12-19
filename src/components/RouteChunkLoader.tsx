"use client";

import type { CSSProperties } from "react";

export default function RouteChunkLoader({
  className = "",
  minHeight = "60vh",
  label = "Loading section",
}: {
  className?: string;
  minHeight?: string;
  label?: string;
}) {
  return (
    <div
      className={`flex items-center justify-center ${className}`}
      style={{ minHeight } as CSSProperties}
      aria-busy="true"
      aria-label={label}
    >
      <div className="flux-spinner text-[#101111]" />
    </div>
  );
}
