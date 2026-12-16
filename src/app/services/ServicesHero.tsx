"use client";

import Image from "next/image";
import { ArrowDown, Plus, ArrowUpRight } from "lucide-react";
import { motion, useScroll, useTransform } from "framer-motion";
import { useRef } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { projects } from "./examples";
import s from "./services.module.css";

const markers = [
  { image: "vases", x: 36, y: 26 },
  { image: "gear", x: 45, y: 60 },
  { image: "villa", x: 65, y: 53 },
];

export default function ServicesHero() {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.23]);
  const opacity = useTransform(scrollYProgress, [0.1, 0.45], [1, 0.65]);
  return (
    <header ref={ref} className={s.hero}>
      <div className={s.head}>
        <h1>3D printing services.</h1>
        <a className={s.button} href="#services">
          Explore services <ArrowDown size={18} />
        </a>
      </div>
      <div className={s.frame}>
        <motion.div
          className={s.collection}
          style={reduced ? undefined : { scale }}
        >
          <Image
            src="/services/collection.webp"
            alt="A blue fox sculpture, yellow spiral vase, gears and a model home"
            fill
            preload
            unoptimized
          />
          <div className={s.scan} aria-hidden="true" />
          {markers.map(({ image, x, y }) => {
            const item = projects.find((p) => p.image === image)!;
            return (
              <motion.a
                className={s.marker}
                key={image}
                href={"#" + item.slug}
                style={{
                  left: x + "%",
                  top: y + "%",
                  opacity: reduced ? 1 : opacity,
                }}
              >
                <Plus size={20} />
                <span>{item.label}</span>
              </motion.a>
            );
          })}
        </motion.div>
        <a className={s.teaser} href="#lighting-decor">
          <Image
            src="/services/bloom-warm.webp"
            alt=""
            width={46}
            height={46}
            unoptimized
          />
          <span>Explore lighting</span>
          <ArrowUpRight size={17} />
        </a>
      </div>
    </header>
  );
}
