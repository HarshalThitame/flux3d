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
      <div className="h-11 w-11 motion-safe:animate-spin rounded-full border-4 border-[#998c7666] border-r-[#101111] border-t-[#ffbf32]" />
    </div>
  );
}
