"use client";

import { useRef } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { motion, useScroll, useSpring, useTransform } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import ScrollReveal from "./ScrollReveal";

const defaultSteps = [
  [
    "Share your design",
    "Upload a model or send a sketch with dimensions. Tell us what the part needs to do.",
  ],
  [
    "Review the quote",
    "Check the material, finish, quantity, price and delivery estimate before you approve.",
  ],
  [
    "Confirm and pay",
    "Approve the details and pay online in rupees. We’ll confirm your order once payment is verified.",
  ],
  [
    "Printing and inspection",
    "We print your parts and check them against your approved design before packing.",
  ],
  [
    "Track your delivery",
    "We deliver to supported PIN codes across India and share a tracking link when available.",
  ],
];

// Horizontal slices of a twisted, fluted vessel, projected onto an inclined plane.
const contours = Array.from({ length: 96 }, (_, i) => {
  const t = i / 95;
  const radius =
    78 +
    62 * Math.sin(Math.PI * Math.pow(t, 0.66)) -
    32 * Math.sin(t * Math.PI * 0.8);
  const points = Array.from({ length: 96 }, (_, j) => {
    const angle = (j * Math.PI) / 48;
    const r = radius * (1 + 0.115 * Math.cos(8 * angle - 9 * t));
    return [
      200 + Math.cos(angle) * r,
      351 - t * 288 + Math.sin(angle) * r * 0.31,
    ]
      .map((n) => n.toFixed(1))
      .join(",");
  });
  return "M" + points.join("L") + "Z";
});

export default function HowItWorksSection({
  steps = defaultSteps,
  pricing = false,
}: {
  steps?: string[][];
  pricing?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 0.35", "end 0.88"],
  });
  const build = useSpring(scrollYProgress, { stiffness: 240, damping: 32 });
  const edge = useTransform(build, [0, 1], ["80%", "0%"]);
  const clip = useTransform(edge, (v) => "inset(" + v + " 0 0 0)");
  return (
    <section className="premium-band studio-process" ref={ref}>
      <div className="studio-wrap studio-columns">
        <div className="studio-model">
          <p className="studio-label">
            {pricing ? "Custom prints" : "How it works"}
          </p>
          <h2>
            {pricing ? "Inside" : "From file"}
            <br />
            {pricing ? "your quote." : "to finish."}
          </h2>
          <svg viewBox="0 0 400 410" aria-hidden="true">
            <defs>
              <linearGradient id="layer-ink">
                <stop stopColor="#a65c0b" />
                <stop offset=".31" stopColor="#fff2aa" />
                <stop offset=".62" stopColor="#ffbb24" />
                <stop offset="1" stopColor="#bd6605" />
              </linearGradient>
              <g id="layer-shape">
                {contours.map((path, i) => (
                  <path d={path} key={i} />
                ))}
              </g>
            </defs>
            <path
              d="M12 352 200 297 388 352 200 408Z M200 16V406 M12 352H388"
              stroke="#55554c"
              fill="none"
              strokeDasharray="3 5"
            />
            <use
              href="#layer-shape"
              stroke="#69695f"
              fill="#151616"
              strokeWidth="0.8"
            />
            <motion.g style={reduced ? {} : { clipPath: clip }}>
              <use
                href="#layer-shape"
                stroke="url(#layer-ink)"
                fill="#6b3909"
                strokeWidth="2.4"
              />
            </motion.g>
          </svg>
          <motion.div
            className="studio-meter"
            style={{ scaleX: reduced ? 1 : build }}
          />
        </div>
        <div className="studio-steps">
          {steps.map(([title, copy], index) => (
            <ScrollReveal key={title} className="studio-row" shift={35}>
              <span>0{index + 1}</span>
              <div>
                <h3>{title}</h3>
                <p>{copy}</p>
              </div>
            </ScrollReveal>
          ))}
          <Link
            href={pricing ? "/instant-quote" : "/contact"}
            className="studio-link"
          >
            {pricing ? "Price my part" : "Discuss your project"}{" "}
            <ArrowUpRight size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}
