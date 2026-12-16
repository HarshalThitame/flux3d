"use client";

import { useRef, type ReactNode } from "react";
import { motion, useScroll, useSpring, useTransform } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";

// Drive each entrance from its own position so reverse scroll retraces it.
export default function ScrollReveal({
  children,
  className,
  shift = 0,
  distance = 48,
}: {
  children: ReactNode;
  className?: string;
  shift?: number;
  distance?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "start 0.64"],
  });
  const travel = useSpring(scrollYProgress, {
    stiffness: 320,
    damping: 36,
    mass: 0.8,
  });
  const y = useTransform(travel, [0, 1], [distance, 0]);
  const x = useTransform(travel, [0, 1], [shift, 0]);
  const opacity = useTransform(travel, [0, 0.72], [0.35, 1]);
  return (
    <motion.div
      ref={ref}
      className={className}
      style={reduced ? { x: 0, y: 0, opacity } : { x, y, opacity }}
    >
      {children}
    </motion.div>
  );
}
