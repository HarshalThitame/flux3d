"use client";

import { useSyncExternalStore } from "react";

const query = "(prefers-reduced-motion: reduce)";

let override: boolean | undefined;
const desktopQuery = "(min-width: 800px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  const desktop = window.matchMedia(desktopQuery);
  const handlePreference = (event: Event) => {
    override = (event as CustomEvent<boolean>).detail;
    onChange();
  };
  desktop.addEventListener("change", onChange);
  window.addEventListener("flux3d-motion", handlePreference);
  return () => {
    media.removeEventListener("change", onChange);
    desktop.removeEventListener("change", onChange);
    window.removeEventListener("flux3d-motion", handlePreference);
  };
}

function readPreference() {
  if (!window.matchMedia(query).matches) return false;
  if (!window.matchMedia(desktopQuery).matches) return true;
  if (override === undefined) {
    try {
      override = localStorage.getItem("flux3d-printer-motion") === "full";
    } catch {
      override = false;
    }
  }
  return !override;
}

// React also uses the server snapshot for the first browser render.
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, readPreference, () => false);
}
