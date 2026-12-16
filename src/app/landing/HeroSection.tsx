"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import "./printer-studio.css";

const services = [
  {
    title: "Multi-colour 3D printing",
    description:
      "Build colour into the part, from lettering to display pieces.",
    image: "colour",
    href: "/services#custom-products",
  },
  {
    title: "Rapid prototyping",
    description:
      "Test the shape, fit and feel of your design in a working prototype.",
    image: "prototype",
    href: "/services#spare-parts-prototypes",
  },
  {
    title: "On-demand production",
    description: "Order a single replacement part or a repeatable small batch.",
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

  useEffect(() => {
    const element = story.current;
    const film = video.current;
    const finalSection = quality.current;
    if (!element || !film || !finalSection) return;
    const desktopMotion = matchMedia(
      "(min-width: 800px) and (min-height: 520px) and (prefers-reduced-motion: no-preference)",
    );
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let filmVisible = false;

    function draw() {
      frame = 0;
      if (!element || !finalSection || !desktopMotion.matches) return;
      const bounds = element.getBoundingClientRect();
      const height = window.innerHeight;
      if (bounds.bottom < -height || bounds.top > height) return;
      const progress = (54 - bounds.top) / height;
      element.style.setProperty("--exit", String(ramp(progress, 0.08, 0.82)));
      element.style.setProperty(
        "--compact",
        String(ramp(progress, 1.08, 1.88)),
      );
      element.toggleAttribute("data-paper", progress >= 1.72);
      element.style.setProperty("--vanish", String(ramp(progress, 2.02, 2.44)));
      const qualityTop = finalSection.getBoundingClientRect().top;
      element.style.setProperty(
        "--wipe",
        String(ramp(-qualityTop / height, -1, -0.1)),
      );
    }
    function schedule() {
      if (desktopMotion.matches && !frame) frame = requestAnimationFrame(draw);
    }
    function updatePlayback() {
      if (!film) return;
      if (reducedMotion.matches || !filmVisible) film.pause();
      else void film.play().catch(() => {});
    }
    function configure() {
      if (!element) return;
      element.toggleAttribute("data-motion", desktopMotion.matches);
      draw();
      updatePlayback();
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        filmVisible = entry.isIntersecting;
        updatePlayback();
      },
      { threshold: 0.45 },
    );
    observer.observe(film);
    desktopMotion.addEventListener("change", configure);
    reducedMotion.addEventListener("change", updatePlayback);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    configure();
    return () => {
      observer.disconnect();
      desktopMotion.removeEventListener("change", configure);
      reducedMotion.removeEventListener("change", updatePlayback);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={story} className="printer-story">
      <div className="studio-tab-rail">
        <Link className="studio-tab" href="/instant-quote">
          Get a quote <ArrowUpRight size={15} />
        </Link>
      </div>
      <div className="studio-runway">
        <div className="studio-stage">
          <section className="studio-outcome" aria-labelledby="outcome-title">
            <h1 id="outcome-title">
              The outcome<span>.</span>
            </h1>
            <figure className="studio-plate">
              <Image
                src="/studio/x2d-studio.webp"
                alt="Bambu Lab X2D with a yellow spiral print and three coloured filament reels"
                width={1800}
                height={1012}
                preload
                unoptimized
              />
              <figcaption>Bambu Lab X2D</figcaption>
            </figure>
            <div className="studio-footline">
              <span>Flux3D / Print studio</span>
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
              Everything your 3D project needs.
              <br />
              <span>Flux3D services.</span>
            </h2>
            <div className="studio-intro-copy">
              <p>
                From the first fit test to the finished batch, we turn your
                designs into parts you can use.
              </p>
              <Link className="studio-link" href="/services">
                Our services <ArrowUpRight size={15} />
              </Link>
            </div>
          </div>
          <div className="studio-cards">
            {services.map((service) => (
              <Link
                key={service.image}
                href={service.href}
                className="studio-card"
              >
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
            ))}
          </div>
        </section>
      </div>
      <section
        ref={quality}
        className="studio-quality"
        aria-labelledby="studio-quality-title"
      >
        <div className="studio-quality-copy">
          <h2 id="studio-quality-title">
            <span>Precision &amp;</span>
            <br />
            quality at
            <br />
            every layer.
          </h2>
          <div>
            <p>
              Watch the A1 lay down raised lettering in three colours on a
              single build plate.
            </p>
            <Link className="studio-link" href="/instant-quote">
              Quote your print <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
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
