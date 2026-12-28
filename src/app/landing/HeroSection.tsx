"use client";

import Image from "next/image";
import StudioPicks from "./StudioPicks";
import Link from "next/link";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUpRight, ZoomIn, ZoomOut } from "lucide-react";
import "./printer-studio.css";
import {
  STUDIO_REVEAL_TRANSITION,
  STUDIO_REVEAL_VIEWPORT,
} from "./studio-motion";

const filaments = [
  { name: "Gold", color: "#ffbf31", hue: 0 },
  { name: "Turquoise", color: "#32e0d0", hue: 128 },
  { name: "Coral", color: "#ff725a", hue: -44 },
];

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
  const [inspect, setInspect] = useState(false);
  const [filament, setFilament] = useState(filaments[0]);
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
    const active = () => cinematicMotion.matches && desktop.matches;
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
      const scale = Math.min(
        1,
        (stage.offsetWidth * 0.225) / assembly.offsetWidth,
        (row.height * 0.85) / assembly.offsetHeight,
      );
      return {
        height,
        rowTop: row.top - origin,
        qualityTop: finalSection.getBoundingClientRect().top - origin,
        center: row.height / 2,
        scale,
      };
    };
    let layout = measure();
    let lastOffset = NaN;
    // Skip the long static stretch between the printer and the quality film.
    let resting = false;

    const draw = (time: number) => {
      frame = 0;
      if (!element || !active()) return;
      const { height, rowTop, qualityTop, center, scale } = layout;
      const offset = Math.min(
        qualityTop + 54,
        54 - element.getBoundingClientRect().top,
      );
      if (offset === lastOffset && position === offset) return;
      lastOffset = offset;
      const betweenScenes =
        offset > rowTop + center + height &&
        offset < qualityTop + 54 - window.innerHeight;
      if (betweenScenes && resting) {
        position = offset;
        return;
      }
      resting = betweenScenes;
      // Ease wheel steps and touch flings without intercepting native scrolling.
      const elapsed = time - previousTime;
      const dt = elapsed > 50 ? 16 : Math.max(1, elapsed);
      previousTime = time;
      const delta = offset - position;
      if (
        betweenScenes ||
        reduced() ||
        Math.abs(delta) < 0.5 ||
        Math.abs(delta) > height * 1.5
      ) {
        position = offset;
        velocity = 0;
      } else {
        // Critically damped spring, integrated in milliseconds across refresh rates.
        const omega = 1 / 40;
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
      stage.style.setProperty("--exit", String(ramp(progress, 0.02, 0.78)));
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
      resting = false;
      lastOffset = NaN;
      if (!active()) return;
      layout = measure();
      schedule();
    }
    function configure() {
      if (!element) return;
      cancelAnimationFrame(frame);
      frame = 0;
      element.toggleAttribute("data-motion", active());
      window.removeEventListener("scroll", schedule);
      if (!active()) {
        updatePlayback();
        return;
      }
      window.addEventListener("scroll", schedule, { passive: true });
      position = 54 - element.getBoundingClientRect().top;
      resting = false;
      lastOffset = NaN;
      layout = measure();
      draw(performance.now());
      updatePlayback();
    }
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            ([entry]) => {
              filmVisible =
                entry.isIntersecting &&
                (desktop.matches || entry.intersectionRatio >= 0.45);
              updatePlayback();
            },
            { threshold: [0, 0.45] },
          );
    observer?.observe(film);
    const resize = new ResizeObserver(refresh);
    resize.observe(element);
    resize.observe(stage);
    resize.observe(intro);
    resize.observe(element.querySelector(".studio-runway")!);
    resize.observe(assembly);
    cinematicMotion.addEventListener("change", configure);
    reducedMotion.addEventListener("change", configure);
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
          <section
            className="studio-outcome"
            aria-labelledby="outcome-title"
            style={{ "--filament": filament.color } as React.CSSProperties}
          >
            <div className="studio-pitch">
              <div className="studio-kicker">
                <i /> On-demand manufacturing
              </div>
              <h1 id="outcome-title">
                Custom 3D <br />
                printing<span>.</span>
              </h1>
              <p>
                From a single prototype to a full batch. Upload your model for
                instant pricing.
              </p>
              <Link href="/instant-quote" className="studio-start">
                <svg
                  viewBox="0 0 28 28"
                  width="28"
                  height="28"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                >
                  <path d="M2 8 14 2 26 8 14 14Z" />
                  <path d="M2 14 14 20 26 14" />
                  <path d="M2 20 14 26 26 20" />
                </svg>
                Get Instant Quote{" "}
                <span>
                  <ArrowUpRight aria-hidden="true" />
                </span>
              </Link>
            </div>
            <figure className="studio-plate">
              <div className="studio-camera">
                <svg
                  className="studio-traces"
                  viewBox="0 0 900 506"
                  aria-hidden="true"
                >
                  {Array.from({ length: 18 }, (_, n) => (
                    <path
                      key={n}
                      d={`M -500 ${435 + n * 9} C 180 ${650 + n * 2} 415 ${-330 + n * 24} 720 ${85 + n * 11} S 1100 460 1360 ${100 + n * 12}`}
                    />
                  ))}
                </svg>
                {/* Align the AMS in the Bambu Lab X2D Combo photo behind the original touchscreen. */}
                <svg
                  className="studio-ams"
                  viewBox="0 0 900 506"
                  aria-hidden="true"
                >
                  <defs>
                    <clipPath id="studio-ams-outline">
                      <path d="M169 195V155L183 154Q185 118 203 114L348 104Q370 105 375 156L379 157V208L367 207V211L185 214Z" />
                    </clipPath>
                  </defs>
                  <path fill="#1a1a1b" d="M390 67L531 77V94L390 88Z" />
                  <g transform="translate(-27 -236) scale(1.52)">
                    <image
                      href="/studio/x2d-combo.webp"
                      width="520"
                      height="520"
                      clipPath="url(#studio-ams-outline)"
                    />
                  </g>
                </svg>
                <Image
                  src="/studio/x2d-studio.webp"
                  alt={`Bambu Lab X2D with a ${filament.name.toLowerCase()} spiral print, AMS 2 Pro and three coloured filament reels`}
                  width={1800}
                  height={1012}
                  preload
                  unoptimized
                />
                {/* Coordinates follow the original 1800 x 1012 studio photograph. */}
                <svg viewBox="0 0 1800 1012" aria-hidden="true">
                  <defs>
                    <clipPath id="studio-lens">
                      <circle cx="620" cy="496" r="300" />
                    </clipPath>
                    <image
                      id="studio-photo"
                      href="/studio/x2d-studio.webp"
                      width="1800"
                      height="1012"
                    />
                    <clipPath
                      id="studio-silhouette"
                      clipPathUnits="objectBoundingBox"
                    >
                      <path
                        transform="scale(.00111111 .00197628)"
                        d="M185 427V85L197 84L203 62L279 57L283 61L279 80L421 74L555 92V423L521 426L514 415L481 417L472 429L424 435Z
                      M659 297C610 265 772 260 833 273Q887 284 854 296V320Q873 332 854 342V364Q873 377 854 387V409C912 446 609 453 659 409V387Q638 377 659 364V342Q638 332 659 320Z"
                      />
                    </clipPath>
                    <clipPath id="studio-object">
                      <path
                        transform="scale(2)"
                        d="M295 224H324Q350 243 340 256Q350 270 322 290H296Q266 270 279 254Q271 242 295 224"
                      />
                    </clipPath>
                    <clipPath id="studio-head">
                      <path d="M671 263 781 260V357H755L750 370H676L671 361Z" />
                    </clipPath>
                    <linearGradient id="studio-rail" x2="0" y2="1">
                      <stop stopColor="#272729" />
                      <stop offset=".7" stopColor="#101012" />
                      <stop offset="1" stopColor="#1c1c1e" />
                    </linearGradient>
                  </defs>
                  <g id="studio-detail">
                    <path
                      fill="url(#studio-rail)"
                      d="M665 262 790 257V393H663Z"
                    />
                    <path
                      stroke="#080809"
                      strokeWidth="13"
                      d="M660 286 790 281"
                    />
                    <path
                      stroke="#646466"
                      strokeWidth="6"
                      d="M656 330 790 325"
                    />
                    <path
                      stroke="#afafb0"
                      strokeWidth="2"
                      d="M656 329 790 324"
                    />
                    <use
                      key={filament.name}
                      href="#studio-photo"
                      clipPath="url(#studio-object)"
                      style={{
                        filter: `hue-rotate(${filament.hue}deg) brightness(1.34) saturate(1.24)`,
                      }}
                      className="studio-sample"
                    />

                    <g className="studio-carriage" transform="translate(-90 0)">
                      <path
                        fill="#161619"
                        d="M679 359H747V412L727 424H694L679 409Z"
                      />
                      <path fill="#373739" d="M694 415H720V437H694Z" />
                      <path fill="#bb9455" d="M699 437H715L709 448H705Z" />
                      <use href="#studio-photo" clipPath="url(#studio-head)" />
                    </g>
                  </g>
                  <path
                    className="studio-thread"
                    transform="scale(2)"
                    d="M854 320 C914 365 881 460 794 453 S621 465 597 480"
                  />
                  {inspect && (
                    <g className="studio-loupe">
                      <g clipPath="url(#studio-lens)">
                        <g transform="translate(620 496) scale(3) translate(-620 -496)">
                          <use href="#studio-photo" />
                          <use href="#studio-detail" />
                        </g>
                      </g>
                      <circle
                        cx="620"
                        cy="496"
                        r="300"
                        fill="none"
                        stroke="var(--filament)"
                        strokeWidth="5"
                      />
                    </g>
                  )}
                </svg>
                <button
                  className="studio-zoom"
                  type="button"
                  aria-label="Inspect print"
                  aria-pressed={inspect}
                  onClick={() => setInspect(!inspect)}
                >
                  {inspect ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
                </button>
                <div className="studio-reels">
                  {filaments.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      aria-label={`Preview ${item.name} filament`}
                      onClick={() => setFilament(item)}
                    />
                  ))}
                </div>
              </div>
              <figcaption>
                <span>Bambu Lab X2D + AMS 2 Pro</span>
                <div
                  className="studio-palette"
                  role="group"
                  aria-label="Preview filament colour"
                >
                  <span>Try a colour</span>
                  {filaments.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      aria-label={item.name}
                      aria-pressed={item === filament}
                      style={{ "--swatch": item.color } as React.CSSProperties}
                      onClick={() => setFilament(item)}
                    />
                  ))}
                </div>
              </figcaption>
            </figure>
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
      <StudioPicks />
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
