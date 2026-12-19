"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUpRight, Layers3 } from "lucide-react";
import "./printer-studio.css";
import {
  STUDIO_REVEAL_TRANSITION,
  STUDIO_REVEAL_VIEWPORT,
} from "./studio-motion";

function PrintPreview() {
  const [progress, setProgress] = useState(78);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (manual || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    let frame: number;
    const start = performance.now();
    function build(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / 2400));
      setProgress(Math.round(78 - 56 * (1 - t) ** 2));
      if (t < 1) frame = requestAnimationFrame(build);
    }
    frame = requestAnimationFrame(build);
    return () => cancelAnimationFrame(frame);
  }, [manual]);

  return (
    <figure
      className="studio-plate"
      style={{ "--printed": progress + "%" } as React.CSSProperties}
    >
      <div className="studio-vase">
        <Image
          src="/studio/price-vase.webp"
          width={1000}
          height={1347}
          alt="Spiral vase transitioning from digital layers to a finished orange print"
          preload
          unoptimized
        />
        <div className="studio-slice" aria-hidden="true" />
      </div>
      <figcaption>
        <span>Model</span>
        <input
          type="range"
          aria-label="Preview print progress"
          value={progress}
          onPointerDown={() => setManual(true)}
          onFocus={() => setManual(true)}
          onChange={(event) => {
            setManual(true);
            setProgress(event.target.valueAsNumber);
          }}
        />
        <span>Print</span>
      </figcaption>
    </figure>
  );
}

const services = [
  {
    title: "Multi-colour 3D printing",
    description: "Print signs, logos and display models in multiple colours.",
    image: "colour",
    href: "/services#custom-products",
  },
  {
    title: "Rapid prototyping",
    description: "Check how a part fits and works before making more.",
    image: "prototype",
    href: "/services#spare-parts-prototypes",
  },
  {
    title: "Small batches",
    description:
      "Order the quantity you need, from one spare part to a short run.",
    image: "production",
    href: "/instant-quote",
  },
];

function ramp(value: number, start: number, end: number) {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export default function HeroSection() {
  const story = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const quality = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [fullMotion, setFullMotion] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem("flux3d-printer-motion") === "full")
        queueMicrotask(() => setFullMotion(true));
    } catch {
      // The control also works when storage is unavailable.
    }
  }, []);

  function toggleMotion() {
    setFullMotion(!fullMotion);
    window.dispatchEvent(
      new CustomEvent("flux3d-motion", { detail: !fullMotion }),
    );
    try {
      localStorage.setItem(
        "flux3d-printer-motion",
        fullMotion ? "system" : "full",
      );
    } catch {
      // Keep the preference for this page only.
    }
  }

  useEffect(() => {
    const element = story.current;
    const film = video.current;
    const finalSection = quality.current;
    const stage = element?.querySelector<HTMLElement>(".studio-stage");
    const intro = element?.querySelector<HTMLElement>(".studio-intro");
    const assembly = element?.querySelector<HTMLElement>(".studio-assembly");
    if (!element || !film || !finalSection || !stage || !intro || !assembly)
      return;
    const cinematicMotion = matchMedia("(min-height: 460px)");
    const desktop = matchMedia("(min-width: 800px)");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const reduced = () =>
      reducedMotion.matches && !(desktop.matches && fullMotion);
    const active = () =>
      cinematicMotion.matches && (desktop.matches || !reduced());
    let frame = 0;
    let filmVisible = false;
    let previousTime = 0;
    let position = 0;
    let velocity = 0;

    // Measure only when geometry changes. Scroll frames only need the story origin.
    const measure = () => {
      const origin = element.getBoundingClientRect().top;
      const height = stage.offsetHeight;
      const row = intro.getBoundingClientRect();
      const stacked = !desktop.matches;
      const scale = Math.min(
        1,
        (stage.offsetWidth * (stacked ? 0.48 : 0.225)) / assembly.offsetWidth,
        (stacked ? height * 0.28 : row.height * 0.85) / assembly.offsetHeight,
      );
      return {
        height,
        rowTop: row.top - origin,
        qualityTop: finalSection.getBoundingClientRect().top - origin,
        center: stacked
          ? (-assembly.offsetHeight * scale) / 2 - 8
          : row.height / 2,
        scale,
      };
    };
    let layout = measure();

    const draw = (time: number) => {
      frame = 0;
      if (!element || !active()) return;
      const { height, rowTop, qualityTop, center, scale } = layout;
      const offset = Math.min(
        qualityTop + 54,
        54 - element.getBoundingClientRect().top,
      );
      // Ease wheel steps and touch flings without intercepting native scrolling.
      const elapsed = time - previousTime;
      const dt = elapsed > 50 ? 16 : Math.max(1, elapsed);
      previousTime = time;
      const delta = offset - position;
      if (
        reduced() ||
        Math.abs(delta) < 0.5 ||
        Math.abs(delta) > height * 1.5
      ) {
        position = offset;
        velocity = 0;
      } else {
        // Critically damped spring, integrated in milliseconds across refresh rates.
        const omega = 1 / (desktop.matches ? 40 : 32);
        const decay = Math.exp(-omega * dt);
        if (velocity * delta < 0) velocity = 0;
        const change = velocity - omega * delta;
        const remaining = (delta - change * dt) * decay;
        position = remaining * delta > 0 ? offset - remaining : offset;
        velocity = (velocity - omega * change * dt) * decay;
        schedule();
      }
      const progress = position / (height + 54);
      const rise = 1 - (rowTop - position) / height;
      const compact = reduced() ? ramp(rise, -0.08, 0.23) : ramp(rise, 0, 0.55);
      // The service row still moves at native speed. Keep its text clear during a fling.
      const lift = Math.max(
        -height,
        Math.min(0, rowTop - offset + center - height / 2),
      );
      stage.style.setProperty(
        "--outcome-visibility",
        progress >= 0.78 ? "hidden" : "visible",
      );
      element.style.setProperty("--exit", String(ramp(progress, 0.02, 0.78)));
      stage.style.setProperty("--compact", String(compact));
      stage.style.setProperty("--lift", lift + "px");
      stage.style.setProperty("--scale", String(1 - (1 - scale) * compact));
      intro.style.setProperty("--paper", ramp(rise, 0.44, 0.76) * 100 + "%");
      finalSection.style.setProperty(
        "--wipe",
        String(
          ramp(1 - (qualityTop + 54 - position) / window.innerHeight, 0, 0.86),
        ),
      );
    };
    function schedule() {
      if (active() && !frame) frame = requestAnimationFrame(draw);
    }
    function updatePlayback() {
      if (!film) return;
      if (reduced() || !filmVisible) film.pause();
      else void film.play().catch(() => {});
    }
    function refresh() {
      layout = measure();
      schedule();
    }
    function configure() {
      if (!element) return;
      cancelAnimationFrame(frame);
      frame = 0;
      element.toggleAttribute("data-motion", active());
      position = 54 - element.getBoundingClientRect().top;
      layout = measure();
      draw(performance.now());
      updatePlayback();
    }
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            ([entry]) => {
              filmVisible = entry.isIntersecting;
              updatePlayback();
            },
            { threshold: 0.45 },
          );
    observer?.observe(film);
    const resize = new ResizeObserver(refresh);
    resize.observe(element);
    resize.observe(stage);
    resize.observe(intro);
    resize.observe(assembly);
    cinematicMotion.addEventListener("change", configure);
    reducedMotion.addEventListener("change", configure);
    window.addEventListener("scroll", schedule, { passive: true });
    desktop.addEventListener("change", configure);
    window.addEventListener("resize", refresh);
    configure();
    return () => {
      observer?.disconnect();
      resize.disconnect();
      cinematicMotion.removeEventListener("change", configure);
      reducedMotion.removeEventListener("change", configure);
      window.removeEventListener("scroll", schedule);
      desktop.removeEventListener("change", configure);
      window.removeEventListener("resize", refresh);
      cancelAnimationFrame(frame);
    };
  }, [fullMotion]);

  return (
    <div
      ref={story}
      className="printer-story"
      data-full-motion={fullMotion || undefined}
    >
      <div className="studio-runway">
        <div className="studio-stage">
          <section className="studio-outcome" aria-labelledby="outcome-title">
            <div className="studio-pitch">
              <h1 id="outcome-title">
                Custom <br />
                3D printing<span>.</span>
              </h1>
              <p>
                Upload your model, choose a material and see what it costs to
                print.
              </p>
              <Link href="/instant-quote" className="studio-start">
                <Layers3 aria-hidden="true" size={22} />
                Get Instant Quote
                <span>
                  <ArrowUpRight aria-hidden="true" />
                </span>
              </Link>
            </div>
            <PrintPreview />
            <div className="studio-footline">
              <span>Made in India</span>
              <button
                type="button"
                className="studio-motion-toggle"
                onClick={toggleMotion}
                aria-pressed={fullMotion}
              >
                {fullMotion ? "Use reduced motion" : "Enable full animation"}
              </button>
              <span>
                Scroll to explore <ArrowDown size={14} />
              </span>
            </div>
          </section>
          <figure className="studio-reveal">
            <span className="studio-watermark" aria-hidden="true">
              Flux3D
            </span>
            <div className="studio-assembly">
              <Image
                src="/studio/a1-combo.webp"
                alt="Full-size Bambu Lab A1 with the four-spool AMS lite and its filament tubes"
                width={1550}
                height={1116}
                loading="eager"
                sizes="(min-width: 800px) 58vw, 94vw"
              />
              <figcaption>
                Bambu Lab A1 <span>/</span> AMS lite
              </figcaption>
            </div>
          </figure>
        </div>
        <section
          className="studio-services"
          id="services"
          aria-labelledby="studio-services-title"
        >
          <div className="studio-intro">
            <h2 id="studio-services-title">
              One prototype.
              <br />
              <span>Or a full batch.</span>
            </h2>
            <div className="studio-intro-copy">
              <p>
                Send your design or sketch. We’ll help you choose a material and
                finish for the job.
              </p>
              <Link className="studio-link" href="/services">
                Explore services <ArrowUpRight size={15} />
              </Link>
            </div>
          </div>
          <div className="studio-cards">
            {services.map((service, index) => (
              <motion.div
                key={service.image}
                className="studio-card-reveal"
                initial={
                  prefersReducedMotion
                    ? { opacity: 0, y: 0 }
                    : { opacity: 0, y: 26 }
                }
                whileInView={{ opacity: 1, y: 0 }}
                viewport={STUDIO_REVEAL_VIEWPORT}
                transition={{
                  ...STUDIO_REVEAL_TRANSITION,
                  delay: index * 0.09,
                }}
              >
                <Link href={service.href} className="studio-card">
                  <div className="studio-symbol">
                    <Image
                      src={`/studio/${service.image}.webp`}
                      alt=""
                      width={200}
                      height={160}
                      sizes="160px"
                    />
                  </div>
                  <h3>{service.title}</h3>
                  <p>{service.description}</p>
                  <ArrowUpRight aria-hidden="true" size={18} />
                </Link>
              </motion.div>
            ))}
          </div>
        </section>
      </div>
      <section
        ref={quality}
        className="studio-quality"
        aria-labelledby="studio-quality-title"
      >
        <motion.div
          className="studio-quality-copy"
          initial={
            prefersReducedMotion ? { opacity: 0, y: 0 } : { opacity: 0, y: 28 }
          }
          whileInView={{ opacity: 1, y: 0 }}
          viewport={STUDIO_REVEAL_VIEWPORT}
          transition={STUDIO_REVEAL_TRANSITION}
        >
          <h2 id="studio-quality-title">
            <span>Colour,</span>
            <br />
            layer by
            <br />
            layer.
          </h2>
          <div>
            <p>
              Watch the Bambu Lab A1 print raised letters in three colours on a
              single sign.
            </p>
            <Link className="studio-link" href="/instant-quote">
              Upload your design <ArrowUpRight size={15} />
            </Link>
          </div>
        </motion.div>
        <figure>
          <video
            ref={video}
            muted
            playsInline
            loop
            preload="none"
            poster="/studio/a1-print.webp"
            aria-label="Bambu Lab A1 printing a raised multicolour sign"
          >
            <source src="/studio/a1-print.mp4" type="video/mp4" />
          </video>
          <figcaption>
            Bambu Lab A1 <span>/</span> Multi-colour printing
          </figcaption>
        </figure>
      </section>
    </div>
  );
}
