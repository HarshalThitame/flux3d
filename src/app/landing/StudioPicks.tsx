"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import styles from "./StudioPicks.module.css";

const picks = [
  {
    name: "LumiLeaf",
    image: "lumileaf",
    slug: "lumileaf-3d-printed-pendant-lamp-modern-botanical-hanging-light",
  },
  {
    name: "HexaGlow",
    image: "hexaglow",
    slug: "hexaglow-3d-printed-honeycomb-table-lamp-warm-led-home-decor",
  },
  {
    name: "Diamora",
    image: "diamora",
    slug: "diamora-sculptural-diamond-table-lamp-3d-printed-warm-led-lamp-for-home-decor",
  },
  {
    name: "Geometric Planters",
    image: "modern-geometric",
    slug: "modern-geometric-3d-printed-planter-pots-designer-indoor-flower-pots-for-home-office",
  },
  {
    name: "Antler Jewellery Stand",
    image: "deer-antler",
    slug: "deer-antler-jewelry-holder-with-tray-luxury-necklace-key-organizer-stand-for-vanity-and-entryway-decor",
  },
];

export default function StudioPicks() {
  const rail = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(true);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);

  function move(direction: number) {
    const el = rail.current;
    if (!el) return;
    const step =
      (el.children[1] as HTMLElement).offsetLeft -
      (el.children[0] as HTMLElement).offsetLeft;
    const end = el.scrollWidth - el.clientWidth;
    const next =
      direction > 0
        ? (Math.floor((el.scrollLeft + 2) / step) + 1) * step
        : (Math.ceil((el.scrollLeft - 2) / step) - 1) * step;
    el.scrollTo({
      left:
        direction > 0 && el.scrollLeft >= end - 2
          ? 0
          : direction < 0 && el.scrollLeft <= 2
            ? end
            : next,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  useEffect(() => {
    const el = rail.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(motion.matches);
    sync();
    motion.addEventListener("change", sync);
    const observer = new IntersectionObserver(
      ([entry]) => {
        setVisible(entry.intersectionRatio >= 0.55);
        if (entry.isIntersecting) el.dataset.entered = "true";
      },
      { threshold: [0, 0.55] },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    if (!visible || !playing || reduced) return;
    const timer = setInterval(() => {
      if (!document.hidden && !rail.current?.matches(":hover")) move(1);
    }, 3200);
    return () => clearInterval(timer);
  }, [visible, playing, reduced]);

  return (
    <section className={styles.panel} aria-labelledby="studio-picks">
      <header>
        <h2 id="studio-picks">Studio picks</h2>
        <Link href="/3d-shop" prefetch={false}>
          Visit Shop <ArrowUpRight size={17} aria-hidden />
        </Link>
      </header>
      <div
        className={styles.gallery}
        ref={rail}
        onFocus={() => setPlaying(false)}
        onPointerDown={() => setPlaying(false)}
        onWheel={(e) => {
          if (e.deltaX) setPlaying(false);
        }}
      >
        {picks.map(({ slug, image, name }, index) => (
          <Link key={slug} href={`/3d-shop/product/${slug}`} prefetch={false}>
            <Image
              src={`/studio/${image}.webp`}
              alt=""
              width={800}
              height={800}
              unoptimized
            />
            <span>0{index + 1}</span>
            <strong>
              {name}
              <ArrowUpRight size={19} aria-hidden />
            </strong>
          </Link>
        ))}
      </div>
      <div className={styles.controls}>
        <span>3D Shop &nbsp; / &nbsp; 05 pieces</span>
        <button
          aria-label="Previous product"
          onClick={() => {
            setPlaying(false);
            move(-1);
          }}
        >
          <ArrowLeft size={17} />
        </button>
        {!reduced && (
          <button
            aria-label={playing ? "Pause carousel" : "Play carousel"}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
        )}
        <button
          aria-label="Next product"
          onClick={() => {
            setPlaying(false);
            move(1);
          }}
        >
          <ArrowRight size={17} />
        </button>
      </div>
    </section>
  );
}
