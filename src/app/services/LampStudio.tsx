"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Sun } from "lucide-react";
import { useInView } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { projects } from "./examples";
import s from "./services.module.css";

const lights = [
  ["daylight", "#737373"],
  ["warm", "#ffe2a3"],
  ["amber", "#ff8733"],
  ["violet", "#de94ff"],
  ["blue", "#6ddaff"],
  ["green", "#8ef8ae"],
] as const;
const lampUrl =
  "/3d-shop/product/flux3d-bloomglow-lotus-3d-printed-rgb-smart-table-lamp";

export default function LampStudio({
  item,
}: {
  item: (typeof projects)[number];
}) {
  const ref = useRef<HTMLElement>(null);
  const visible = useInView(ref, { amount: 0.32, once: true });
  const reduced = useReducedMotion();
  const [selection, select] = useState<number | null>(null);
  const [started, start] = useState(false);
  useEffect(() => {
    if (!visible || reduced || selection !== null) return;
    const timer = setTimeout(() => start(true), 550);
    return () => clearTimeout(timer);
  }, [visible, reduced, selection]);
  const current = selection ?? (reduced || started ? 1 : 0);
  const [colour, tint] = lights[current];
  return (
    <article ref={ref} className={s.lamp} id={item.slug}>
      <figure className={s.lightbox}>
        {lights.map(([name], i) => (
          <Image
            key={name}
            fill
            unoptimized
            src={"/services/bloom-" + name + ".webp"}
            alt={current === i ? "BloomGlow lotus table lamp, " + name : ""}
            style={{ opacity: i === current ? 1 : 0 }}
          />
        ))}
        <figcaption>BloomGlow &nbsp; / &nbsp; Lotus table lamp</figcaption>
      </figure>
      <div className={s.lampCopy}>
        <div className={s.halo} style={{ background: tint }} />
        <a className={s.count} href="#services">
          01 &nbsp; / &nbsp; Home collection
        </a>
        <h2>{item.title}.</h2>
        <p>{item.copy}</p>
        <fieldset className={s.swatches}>
          <legend>
            Try the light <span aria-live="polite">{colour}</span>
          </legend>
          {lights.map(([name, hex], i) => (
            <button
              key={name}
              type="button"
              aria-label={"Light " + name}
              aria-pressed={i === current}
              onClick={() => select(i)}
            >
              {i === 0 ? (
                <Sun size={20} />
              ) : (
                <span style={{ background: hex }} />
              )}
            </button>
          ))}
        </fieldset>
        <div className={s.actions}>
          <Link href={lampUrl} className={s.button}>
            Shop BloomGlow <ArrowUpRight size={18} />
          </Link>
          <Link href="/3d-shop/category/home-decor">
            Home décor <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className={s.browse}>
          <Link href="/3d-shop/category/table-lamps">Table lamps</Link>
          <Link href="/3d-shop/category/pendant-lights">Pendant lights</Link>
        </div>
      </div>
    </article>
  );
}
