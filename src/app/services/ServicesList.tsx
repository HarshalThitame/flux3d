"use client";

import { useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, MessageCircle } from "lucide-react";
import {
  motion,
  useScroll,
  useTransform,
  useMotionTemplate,
} from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { STUDIO_REVEAL_TRANSITION } from "../landing/studio-motion";
import LampStudio from "./LampStudio";
import ScrollReveal from "../landing/ScrollReveal";
import { projects } from "./examples";
import s from "./services.module.css";

function Sample({
  item,
}: {
  item: Extract<(typeof projects)[number], { point: number[] }>;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 96%", "center 56%"],
  });
  // Reveal the finished surface from the build plate up, then mark the key detail.
  const top = useTransform(scrollYProgress, [0, 0.76], [100, 0]);
  const clipPath = useMotionTemplate`inset(${top}% 0 0)`;
  const opacity = useTransform(scrollYProgress, [0.72, 1], [0, 1]);
  const scale = useTransform(scrollYProgress, [0.68, 1], [0.7, 1]);
  const [x, y] = item.point;
  return (
    <figure ref={ref} className={s.sample}>
      <Image
        src={"/services/" + item.image + ".webp"}
        alt={item.alt}
        fill
        unoptimized
      />
      {!reduced && (
        <motion.div className={s.print} style={{ clipPath }} aria-hidden>
          <Image
            src={"/services/" + item.image + ".webp"}
            alt=""
            fill
            unoptimized
          />
        </motion.div>
      )}
      <svg className={s.trace} viewBox="0 0 100 100" aria-hidden="true">
        <motion.path
          d={item.trace}
          fill="none"
          stroke="white"
          strokeWidth=".48"
          initial={false}
          whileInView={
            reduced ? undefined : { pathLength: [0, 1], opacity: [0, 1, 0.85] }
          }
          viewport={{ amount: 0.8 }}
          transition={{ ...STUDIO_REVEAL_TRANSITION, duration: 1.1 }}
        />
      </svg>
      <motion.figcaption
        className={s.note}
        style={{
          left: x + "%",
          top: y + "%",
          opacity: reduced ? 1 : opacity,
          scale: reduced ? 1 : scale,
        }}
      >
        <span>{item.feature}</span>
      </motion.figcaption>
    </figure>
  );
}

export default function ServicesList({
  whatsappNumber,
}: {
  whatsappNumber: string;
}) {
  return (
    <>
      <nav id="services" className={s.index} aria-label="Choose a service">
        {projects.map((item, i) => (
          <a href={"#" + item.slug} key={item.slug}>
            <small>0{i + 1}</small>
            {item.label}
          </a>
        ))}
      </nav>
      {projects.map((item, i) =>
        !("point" in item) ? (
          <LampStudio key={item.slug} item={item} />
        ) : (
          <article key={item.slug} id={item.slug} className={s.project}>
            <Sample item={item} />
            <ScrollReveal className={s.copy}>
              <a href="#services" className={s.count}>
                Services &nbsp; / &nbsp; 0{i + 1} of{" "}
                {String(projects.length).padStart(2, "0")}
              </a>
              <h2>{item.title}.</h2>
              <p>{item.copy}</p>
              <div className={s.brief}>
                <strong>What to send</strong>
                {item.prepare}
              </div>
              <div className={s.actions}>
                <Link className={s.button} href="/instant-quote">
                  Get a quote <ArrowUpRight size={18} />
                </Link>
                <a
                  href={
                    "https://wa.me/" +
                    whatsappNumber +
                    "?text=" +
                    encodeURIComponent(
                      "Hi Flux3D, I’d like to discuss " +
                        item.title.toLowerCase() +
                        ".",
                    )
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={18} /> WhatsApp
                </a>
              </div>
            </ScrollReveal>
          </article>
        ),
      )}
    </>
  );
}
