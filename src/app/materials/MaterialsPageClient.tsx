"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import ScrollReveal from "../landing/ScrollReveal";
import { price, type MaterialRate } from "../pricing/MaterialRates";
import { guide as illustrations, reels } from "./guide";
import s from "./materials.module.css";

type Props = { rates: MaterialRate[] };
function rateFor(rates: MaterialRate[], name: string) {
  return rates.find((r) => r.name.trim().toUpperCase() === name.toUpperCase());
}

function ReelStory({ rates }: Props) {
  const slides = reels.flatMap((reel) => {
    const rate = rateFor(rates, reel.name);
    const material = illustrations.find((item) => item.name === reel.name);
    return rate && material ? [{ ...reel, material, rate }] : [];
  });
  const story = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const { scrollYProgress } = useScroll({
    target: story,
    offset: ["start 54px", "end end"],
  });
  // Only the reel follows the spring. The browser owns the page scroll.
  const progress = useSpring(scrollYProgress, {
    stiffness: 360,
    damping: 36,
    mass: 0.8,
  });
  const turn = useTransform(progress, [0, 1], [-3, 23]);
  const lift = useTransform(progress, [0, 0.5, 1], [0, -10, 0]);
  const step = useTransform(scrollYProgress, (value) =>
    Math.round(value * (slides.length - 1)),
  );
  const isPinned = () =>
    story.current &&
    getComputedStyle(story.current.firstElementChild!).position === "sticky";
  useMotionValueEvent(step, "change", (value) => {
    if (!reduced && isPinned()) setIndex(value);
  });
  function choose(i: number) {
    const el = story.current;
    if (el && isPinned()) {
      const travel = el.offsetHeight - window.innerHeight + 54;
      window.scrollBy({
        top:
          el.getBoundingClientRect().top -
          54 +
          (travel * i) / Math.max(1, slides.length - 1),
        behavior: "instant",
      });
    }
    setIndex(i);
  }
  const reel = slides[index] ?? slides[0];
  if (!reel) return <h1>3D printing materials</h1>;
  const material = reel.material;
  const rate = rateFor(rates, reel.name);
  return (
    <section ref={story} className={s.story} data-static={reduced}>
      <div className={s.stage}>
        <header>
          <h1>3D printing materials.</h1>
          <a href="#compare">
            Compare prices <ArrowDown size={16} />
          </a>
        </header>
        <div className={s.scene}>
          <div className={s.visual}>
            <svg className={s.strand} viewBox="0 0 800 600" aria-hidden="true">
              <path
                d="M400 302 C 638 308 778 519 610 521 S 487 378 769 427 Q 933 457 990 244"
                fill="none"
                stroke={reel.color}
                strokeWidth="5"
              />
            </svg>
            <motion.div
              className={s.spool}
              style={reduced ? undefined : { rotate: turn, y: lift }}
            >
              {slides.map((slide, i) => (
                <Image
                  key={slide.file}
                  src={`/studio/materials/${slide.file}.webp`}
                  alt={`Illustration of a ${slide.brand} ${slide.name} filament spool`}
                  aria-hidden={i !== index}
                  style={{
                    transform:
                      reduced || i === index
                        ? "none"
                        : `translate3d(${slide.x / 4}px,${slide.y / 4}px,0) rotate(${slide.angle / 2}deg) scale(.94)`,
                  }}
                  width={1200}
                  height={1200}
                  unoptimized
                  loading="eager"
                  fetchPriority={i === 0 ? "high" : "low"}
                />
              ))}
            </motion.div>
            <div className={s.sample}>
              {slides.map(({ material }, i) => (
                <Image
                  key={material.file}
                  src={`/studio/materials/${material.file}.webp`}
                  width={800}
                  height={800}
                  alt={`${material.name} example – ${material.object}`}
                  aria-hidden={i !== index}
                  unoptimized
                  loading="eager"
                  fetchPriority="low"
                />
              ))}
            </div>
          </div>
          <motion.div
            key={reel.file}
            className={s.copy}
            initial={reduced ? false : { opacity: 0.72, y: 7 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.26, ease: "easeOut" }}
          >
            <p className="studio-label">
              0{index + 1} / {reel.brand}
            </p>
            <h2>{reel.name}</h2>
            <p>{material.title}</p>
            <div className={s.cost}>
              {rate ? (
                <>
                  <strong>
                    {price(rate.price_per_gram)}
                    <small>/g</small>
                  </strong>
                  <span>
                    Example · 50 g × {price(rate.price_per_gram)} ={" "}
                    <b>{price(50 * rate.price_per_gram)}</b>
                  </span>
                </>
              ) : (
                <Link href="/contact">Request a rate ↗</Link>
              )}
            </div>
            <small>Material only · Printer time is extra</small>
          </motion.div>
        </div>
        <div className={s.rail} role="group" aria-label="Filament examples">
          {slides.map((r, i) => (
            <button
              key={r.brand}
              aria-pressed={index === i}
              onClick={() => choose(i)}
            >
              <i style={{ background: r.color }} />
              {r.brand}
              <span>{r.name}</span>
            </button>
          ))}
        </div>
        <div className="studio-footline">
          <span>Illustrative reels · Confirm brand availability</span>
          <a href="#guide">
            Material guide <ArrowDown size={14} />
          </a>
        </div>
      </div>
    </section>
  );
}

function Comparison({ rates }: Props) {
  const [grams, setGrams] = useState(50);
  const max = Math.max(...rates.map((r) => r.price_per_gram));
  return (
    <section id="compare" className={s.compare}>
      <div className="studio-wrap studio-columns">
        <ScrollReveal shift={-32}>
          <p className="studio-label">Material cost / INR</p>
          <h2>
            Same weight.
            <br />
            Different prices.
          </h2>
          <p>
            Move the slider to compare the cost of the plastic alone. Your file
            determines printer time and the final quote.
          </p>
          <label className={s.weight}>
            Print weight <strong>{grams} g</strong>
            <input
              type="range"
              min="5"
              max="500"
              step="5"
              aria-label="Print weight in grams"
              value={grams}
              onChange={(e) => setGrams(e.currentTarget.valueAsNumber)}
            />
          </label>
          <Link className="studio-link" href="/pricing#material-rates">
            Add printer time <ArrowUpRight size={16} />
          </Link>
        </ScrollReveal>
        <div className={s.rows}>
          {rates.map((r) => (
            <div key={r.name}>
              <div>
                <b>{r.name}</b>
                {r.machine_rate == null && <small>Enquiry</small>}
                <span>{price(r.price_per_gram)}/g</span>
                <strong>{price(grams * r.price_per_gram)}</strong>
              </div>
              <div className={s.track}>
                <div
                  style={{
                    width: `${(100 * grams * r.price_per_gram) / (500 * max)}%`,
                  }}
                />
              </div>
            </div>
          ))}
          <p>Include supports when checking your print weight.</p>
        </div>
      </div>
    </section>
  );
}

export default function MaterialsPageClient({ rates }: Props) {
  const [category, filter] = useState("All");
  const guide = rates.map((rate) => {
    const illustration = illustrations.find((item) => item.name === rate.name);
    return {
      name: rate.name,
      file: illustration?.file,
      object: illustration?.object,
      category: illustration?.category || "Other",
      use: rate.summary,
      limit: rate.recommendedFor,
      colors: rate.colors,
    };
  });
  if (!rates.length)
    return (
      <section className={s.guide}>
        <h1>Materials unavailable</h1>
        <p>Please try again shortly.</p>
      </section>
    );
  return (
    <>
      <ReelStory rates={rates} />
      <section className={s.guide} id="guide">
        <ScrollReveal>
          <p className="studio-label">Material guide</p>
          <h2>What are you making?</h2>
        </ScrollReveal>
        <div className={s.filters} role="group" aria-label="Filter by use">
          {["All", ...new Set(guide.map((item) => item.category))].map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              onClick={() => filter(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className={s.grid}>
          {guide
            .filter((item) => category === "All" || category === item.category)
            .map((item) => {
              const rate = rateFor(rates, item.name);
              return (
                <ScrollReveal key={item.name}>
                  <article>
                    {item.file && (
                      <figure>
                        <Image
                          src={`/studio/materials/${item.file}.webp`}
                          alt={`${item.object} in ${item.name}`}
                          width={800}
                          height={800}
                          unoptimized
                        />
                        <figcaption>{item.object}</figcaption>
                      </figure>
                    )}
                    <div className={s.heading}>
                      <h3>{item.name}</h3>
                      <b>
                        {rate
                          ? price(rate.price_per_gram) + "/g"
                          : "On request"}
                      </b>
                    </div>
                    <p>{item.use}</p>
                    {item.limit && <p>Best for {item.limit}</p>}
                    {item.colors.length > 0 && (
                      <p>Colours · {item.colors.join(", ")}</p>
                    )}
                    <Link
                      href={
                        rate?.machine_rate == null
                          ? "/contact"
                          : `/instant-quote?material=${encodeURIComponent(rate.id)}`
                      }
                    >
                      {rate?.machine_rate == null
                        ? "Enquire about"
                        : "Get a quote for"}{" "}
                      {item.name} <ArrowUpRight size={16} />
                    </Link>
                  </article>
                </ScrollReveal>
              );
            })}
        </div>
      </section>
      <Comparison rates={rates} />
    </>
  );
}
