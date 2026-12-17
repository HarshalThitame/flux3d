"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  useScroll,
  useMotionValueEvent,
  useSpring,
  motion,
} from "framer-motion";
import { ArrowDown, ArrowUpRight, ChevronDown } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import MaterialRates, { price, type MaterialRate } from "./MaterialRates";
import s from "./pricing.module.css";

export default function PricingHero({
  materials,
}: {
  materials: MaterialRate[];
}) {
  const story = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [index, select] = useState(0);
  const [manual, setManual] = useState<number | null>(null);
  const [example, setExample] = useState(75);
  const { scrollYProgress } = useScroll({
    target: story,
    offset: ["start 54px", "end end"],
  });
  const progress = useSpring(scrollYProgress, { stiffness: 240, damping: 32 });
  useMotionValueEvent(progress, "change", (value) => {
    if (
      !reduced &&
      manual === null &&
      story.current &&
      story.current.offsetHeight > window.innerHeight
    )
      setExample(75 + Math.round(Math.min(1, Math.max(0, value)) * 100));
  });
  const grams = manual ?? (reduced ? 100 : example);
  const material = materials[index];
  return (
    <>
      <section
        ref={story}
        className={s.story}
        data-static={reduced || !material}
      >
        <div className={s.stage}>
          <header>
            <h1>3D printing prices.</h1>
            <a href="#material-rates" onClick={() => setManual(grams)}>
              Compare rates <ArrowDown size={16} />
            </a>
          </header>
          <div className={s.scene}>
            <div className={s.visual}>
              <motion.div
                className={s.object}
                animate={{
                  scale:
                    reduced || !material ? 0.9 : Math.pow(grams / 250, 0.24),
                }}
                transition={{ duration: reduced ? 0 : 0.12 }}
              >
                <Image
                  src="/studio/price-vase.webp"
                  alt="Amber spiral vase illustrating how print size affects material use"
                  width={1000}
                  height={1347}
                  unoptimized
                  preload
                />
              </motion.div>
            </div>
            <div className={s.controls}>
              {material ? (
                <>
                  <p className="studio-label">Material cost only</p>
                  <output
                    className={s.total}
                    aria-live={manual === null ? "off" : "polite"}
                  >
                    {price(grams * material.price_per_gram)}
                  </output>
                  <div className={s.formula}>
                    <label>
                      {material.name} <ChevronDown size={16} />
                      <select
                        aria-label="Print material"
                        value={index}
                        onChange={(e) => select(Number(e.target.value))}
                      >
                        {materials.map((m, i) => (
                          <option key={m.name} value={i}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <span>
                      {price(material.price_per_gram)}/g × <b>{grams} g</b>
                    </span>
                  </div>
                  <input
                    aria-label="Example weight in grams"
                    type="range"
                    min="10"
                    max="250"
                    value={grams}
                    onChange={(e) => setManual(e.currentTarget.valueAsNumber)}
                  />
                  <p>
                    Change the weight or material to see the cost. A full quote
                    adds printer time, finishing and delivery where applicable.
                  </p>
                </>
              ) : (
                <p>
                  Upload your design for a custom price based on weight, print
                  time and finish.
                </p>
              )}
              <Link
                href={
                  material?.machine_rate == null
                    ? "/contact"
                    : `/instant-quote?material=${encodeURIComponent(material.id)}`
                }
              >
                {material?.machine_rate == null
                  ? "Request a quote"
                  : "Get a quote"}{" "}
                <ArrowUpRight size={18} />
              </Link>
            </div>
          </div>
          <div className="studio-footline">
            <span>Spiral vase / Example print</span>
            <span>
              {manual === null && material && !reduced
                ? "Scroll to scale"
                : "Explore rates"}{" "}
              <ArrowDown size={15} />
            </span>
          </div>
        </div>
      </section>
      <MaterialRates
        materials={materials}
        selected={index}
        onSelect={select}
        grams={grams}
        changeWeight={setManual}
      />
    </>
  );
}
