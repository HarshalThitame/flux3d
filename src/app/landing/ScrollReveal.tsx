"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import {
  STUDIO_REVEAL_TRANSITION,
  STUDIO_REVEAL_VIEWPORT,
} from "./studio-motion";

export default function ScrollReveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <motion.div
      className={className}
      initial={reducedMotion ? { opacity: 0, y: 0 } : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={STUDIO_REVEAL_VIEWPORT}
      transition={{ ...STUDIO_REVEAL_TRANSITION, delay }}
    >
      {children}
    </motion.div>
  );
}
