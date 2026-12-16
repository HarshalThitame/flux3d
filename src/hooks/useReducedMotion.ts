"use client";

import { useSyncExternalStore } from "react";

const query = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function readPreference() {
  return window.matchMedia(query).matches;
}

// React also uses the server snapshot for the first browser render.
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, readPreference, () => false);
}
