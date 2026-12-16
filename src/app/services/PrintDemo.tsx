"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "framer-motion";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import s from "./services.module.css";

const layers = 180;
const segments = 120;

// Project each fluted cross-section onto the tilted bed. Retain the
// completed layers so only the latest ring needs drawing during playback.
function section(layer: number, angle: number) {
  const t = layer / layers;
  const radius =
    (104 + 36 * Math.sin(t * Math.PI * 2) - 17 * t) *
    (1 + 0.085 * Math.sin(12 * (angle - 1.35 * t)));
  return [
    300 + radius * Math.cos(angle),
    414 - layer * 1.8 + radius * Math.sin(angle) * 0.29,
  ];
}

function drawLayer(ctx: CanvasRenderingContext2D, layer: number) {
  const points = Array.from({ length: segments }, (_, i) =>
    section(layer, (2 * Math.PI * i) / segments),
  );
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.strokeStyle = "#ffc045";
  ctx.lineWidth = 1.5;
  const rim = 414 - layer * 1.8;
  const inside = ctx.createLinearGradient(300, rim - 38, 300, rim + 25);
  inside.addColorStop(0, "#ef9a18");
  inside.addColorStop(1, "#592200");
  ctx.fillStyle = inside;
  ctx.fill();
  ctx.stroke();
  // Visible faces run left to right across the front half of the vessel.
  for (let i = 0; i < segments / 2; i++) {
    const [x, y] = points[i],
      [u, v] = points[i + 1];
    if (u > x) continue;
    const light = Math.max(
      0,
      Math.cos(Math.atan2((v - y) / 0.29, x - u) + 0.65),
    );
    ctx.fillStyle = `hsl(${29 + light * 14} 96% ${24 + light * 39}%)`;
    ctx.beginPath();
    ctx.moveTo(x + 0.6, y);
    ctx.lineTo(u - 0.6, v);
    ctx.lineTo(u - 0.6, v + 2);
    ctx.lineTo(x + 0.6, y + 2);
    ctx.fill();
  }
}

export default function PrintDemo() {
  const ref = useRef<HTMLCanvasElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduced = useReducedMotion();
  const [layer, setLayer] = useState(1);
  const [paused, pause] = useState(false);
  const [manual, override] = useState(false);
  const shown = reduced && !manual ? layers : layer;
  const playing = !paused && shown < layers;
  const last = useRef(0);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    if (last.current > shown) {
      ctx.clearRect(0, 0, 600, 500);
      last.current = 0;
    }
    while (last.current < shown) drawLayer(ctx, ++last.current);
  }, [shown]);
  useEffect(() => {
    if (!playing || !inView) return;
    const timer = setInterval(
      () => setLayer((n) => Math.min(layers, n + 1)),
      42,
    );
    return () => clearInterval(timer);
  }, [playing, inView]);
  const [x, y] = section(shown, shown * 0.22);
  return (
    <div className={s.demo}>
      <div className={s.model}>
        <canvas
          ref={ref}
          width="1200"
          height="1000"
          aria-label="Layer-by-layer simulation of a fluted vase"
        />
        <svg viewBox="0 0 600 500" aria-hidden="true">
          <g
            transform={`translate(${x} ${y})`}
            opacity={shown === layers ? 0 : 1}
          >
            <path d="M-4 -7 H4 L1 0H-1Z" fill="#ffd37b" />
            <path d="M-12 -21H12V-9L6 -6H-6L-12 -9Z" fill="#cf8a27" />
            <path
              d="M-26 -70H26V-30L16 -20H-16L-26 -30Z"
              fill="#333538"
              stroke="#aaa"
            />
            <path
              d="M-16 -58H16 M-16 -51H16 M-16 -44H16"
              stroke="#090909"
              strokeWidth="4"
            />
            <path d="M0 -70V-520" stroke="#ffbf32" strokeWidth="5" />
          </g>
        </svg>
      </div>
      <div>
        <small>FDM printing &nbsp; / &nbsp; Simulation</small>
        <h2>Layer by layer.</h2>
        <p>
          A heated nozzle lays down thin lines of melted filament. Each pass
          adds height until the flat base becomes a spiral vase.
        </p>
        <div className={s.playback}>
          <button
            type="button"
            aria-label={
              shown === layers
                ? "Replay print"
                : playing
                  ? "Pause print"
                  : "Play print"
            }
            onClick={() => {
              override(true);
              if (shown === layers) setLayer(1);
              pause(playing);
            }}
          >
            {shown === layers ? <RotateCcw /> : playing ? <Pause /> : <Play />}
          </button>
          <input
            type="range"
            min={1}
            max={layers}
            value={shown}
            aria-label="Print layer"
            onChange={(e) => {
              override(true);
              pause(true);
              setLayer(Number(e.currentTarget.value));
            }}
          />
          <output>
            {shown} / {layers}
          </output>
        </div>
      </div>
    </div>
  );
}
