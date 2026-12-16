"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import {
  STUDIO_REVEAL_TRANSITION,
  STUDIO_REVEAL_VIEWPORT,
} from "@/app/landing/studio-motion";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Quote,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";

type Testimonial = {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  customer_name: string | null;
  is_verified_purchase: boolean;
  order_type: string;
  created_at: string;
  image_urls: string[];
};

type TestimonialsResponse = {
  testimonials?: Testimonial[];
  count?: number;
  avg_rating?: number;
};

const GRADIENTS = [
  "from-[#76613d] to-[#c9a962]",
  "from-[#4e4c45] to-[#9d8f6b]",
  "from-[#59483f] to-[#b18e63]",
  "from-[#665a48] to-[#c8b58b]",
  "from-[#383a37] to-[#87816e]",
];

function avatarGradient(name: string | null): string {
  if (!name) return GRADIENTS[0];
  return GRADIENTS[name.charCodeAt(0) % GRADIENTS.length];
}

function initials(name: string | null): string {
  const words = (name ?? "Client").trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

function orderTypeLabel(type: string): string {
  if (type === "shop") return "3D Shop";
  if (type === "custom_order") return "Custom project";
  return "Instant quote";
}

function StarRow({
  rating,
  className = "",
}: {
  rating: number;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center gap-1 ${className}`}
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          aria-hidden
          className={`h-4 w-4 ${star <= rating ? "fill-[#C9A962] text-[#C9A962]" : "fill-white/15 text-white/15"}`}
        />
      ))}
    </div>
  );
}

function CustomerIdentity({
  testimonial,
  compact = false,
}: {
  testimonial: Testimonial;
  compact?: boolean;
}) {
  const name = testimonial.customer_name ?? "FLUX3D client";

  return (
    <div className="flex min-w-0 items-center gap-3">
      <div
        aria-hidden
        className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${avatarGradient(testimonial.customer_name)} font-semibold text-white shadow-[0_10px_22px_rgba(15,23,42,0.22)] ${compact ? "h-9 w-9 text-[11px]" : "h-12 w-12 text-sm"}`}
      >
        {initials(testimonial.customer_name)}
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-[#f3efe5]">{name}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-300">
          {testimonial.is_verified_purchase ? (
            <span className="inline-flex items-center gap-1 font-medium text-[#e4cf96]">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
              Verified client
            </span>
          ) : null}
          <span className="text-stone-400">
            {orderTypeLabel(testimonial.order_type)}
          </span>
        </div>
      </div>
    </div>
  );
}

function ReviewCard({
  testimonial,
  index,
}: {
  testimonial: Testimonial;
  index: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  const reviewText =
    testimonial.body || testimonial.title || "A trusted FLUX3D client.";

  return (
    <motion.article
      initial={
        prefersReducedMotion ? { opacity: 0, y: 0 } : { opacity: 0, y: 26 }
      }
      whileInView={{ opacity: 1, y: 0 }}
      viewport={STUDIO_REVEAL_VIEWPORT}
      transition={{
        ...STUDIO_REVEAL_TRANSITION,
        delay: Math.min(index * 0.06, 0.18),
      }}
      className="group flex min-h-[274px] w-[min(82vw,350px)] shrink-0 snap-start flex-col rounded-[1.5rem] border border-white/10 bg-[#f3efe5]/[0.045] p-5 shadow-[0_16px_42px_rgba(0,0,0,0.12)] transition duration-300 hover:-translate-y-1 hover:border-[#C9A962]/45 hover:bg-[#f3efe5]/[0.075] sm:w-[350px]"
    >
      <div className="flex items-center justify-between gap-4">
        <StarRow rating={testimonial.rating} />
        <span className="rounded-full border border-white/10 bg-white/[0.055] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.13em] text-stone-300">
          {orderTypeLabel(testimonial.order_type)}
        </span>
      </div>
      {testimonial.title ? (
        <h3 className="mt-5 text-base font-semibold leading-snug text-white">
          {testimonial.title}
        </h3>
      ) : null}
      <p
        className={`text-sm leading-6 text-stone-300 ${testimonial.title ? "mt-2" : "mt-5"}`}
      >
        &ldquo;{reviewText}&rdquo;
      </p>
      <div className="mt-auto border-t border-white/10 pt-4">
        <CustomerIdentity testimonial={testimonial} compact />
      </div>
    </motion.article>
  );
}

function TestimonialSkeleton() {
  return (
    <section
      className="bg-[#101111] py-20 sm:py-24"
      aria-label="Customer testimonials"
      aria-busy="true"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
        <div className="h-4 w-40 animate-pulse rounded-full bg-white/10" />
        <div className="mt-5 h-12 max-w-xl animate-pulse rounded-xl bg-white/10" />
        <div className="mt-12 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="h-72 animate-pulse rounded-[2rem] bg-white/[0.07]" />
          <div className="h-72 animate-pulse rounded-[2rem] bg-white/[0.05]" />
        </div>
      </div>
    </section>
  );
}

export default function TestimonialsSection() {
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [count, setCount] = useState(0);
  const [avgRating, setAvgRating] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const railRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const controller = new AbortController();

    async function loadTestimonials() {
      try {
        const response = await fetch("/api/testimonials", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Unable to load testimonials");
        const data = (await response.json()) as TestimonialsResponse;
        setTestimonials(data.testimonials ?? []);
        setCount(data.count ?? 0);
        setAvgRating(data.avg_rating ?? 0);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setTestimonials([]);
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadTestimonials();
    return () => controller.abort();
  }, []);

  const scrollRail = useCallback((direction: "previous" | "next") => {
    railRef.current?.scrollBy({
      left: direction === "next" ? 374 : -374,
      behavior: "smooth",
    });
  }, []);

  if (isLoading) return <TestimonialSkeleton />;
  if (testimonials.length === 0) return null;

  const [featured, ...remainingTestimonials] = testimonials;
  const railTestimonials =
    remainingTestimonials.length > 0 ? remainingTestimonials : testimonials;
  const visibleCount = count || testimonials.length;

  return (
    <section
      className="studio-testimonials relative isolate overflow-hidden bg-[#101111] py-20 text-[#f3efe5] sm:py-24"
      aria-labelledby="testimonials-heading"
    >
      <div
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
        aria-hidden
      >
        <div className="absolute -left-32 top-10 h-80 w-80 rounded-full bg-[#C9A962]/10 blur-3xl" />
        <div className="absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-[#d4af37]/10 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      </div>

      <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
        <div className="flex flex-col gap-8 border-b border-[#f3efe5]/12 pb-10 lg:flex-row lg:items-end lg:justify-between">
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 0, y: 0 }
                : { opacity: 0, y: 28 }
            }
            whileInView={{ opacity: 1, y: 0 }}
            viewport={STUDIO_REVEAL_VIEWPORT}
            transition={STUDIO_REVEAL_TRANSITION}
            className="max-w-2xl"
          >
            <p className="inline-flex items-center gap-2 rounded-full border border-[#C9A962]/35 bg-[#C9A962]/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#e4cf96]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              Client outcomes
            </p>
            <h2
              id="testimonials-heading"
              className="mt-5 max-w-xl font-[var(--font-space),Arial,sans-serif] text-4xl font-semibold uppercase leading-[0.98] tracking-[-0.065em] text-[#f3efe5] sm:text-5xl"
            >
              Trusted for work that needs to be right.
            </h2>
            <p className="mt-5 max-w-xl text-base leading-7 text-stone-300 sm:text-lg">
              A closer look at the makers, teams, and businesses who choose
              FLUX3D for dependable execution and thoughtful support.
            </p>
          </motion.div>

          <div className="grid grid-cols-2 divide-x divide-white/10 self-start rounded-2xl border border-white/10 bg-[#f3efe5]/[0.045] px-2 py-3 sm:self-auto">
            <div className="px-4 sm:px-6">
              <div className="flex items-center gap-1.5 text-lg font-semibold text-[#f3efe5]">
                <Star
                  className="h-4 w-4 fill-[#C9A962] text-[#C9A962]"
                  aria-hidden
                />
                {avgRating.toFixed(1)}
              </div>
              <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.12em] text-stone-400">
                Average rating
              </p>
            </div>
            <div className="px-4 sm:px-6">
              <p className="text-lg font-semibold text-[#f3efe5]">
                {visibleCount.toLocaleString("en-IN")}+
              </p>
              <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.12em] text-stone-400">
                Client reviews
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 grid items-stretch gap-5 lg:grid-cols-[minmax(0,1.04fr)_minmax(360px,0.96fr)]">
          <motion.article
            initial={
              prefersReducedMotion
                ? { opacity: 0, y: 0 }
                : { opacity: 0, y: 28 }
            }
            whileInView={{ opacity: 1, y: 0 }}
            viewport={STUDIO_REVEAL_VIEWPORT}
            transition={STUDIO_REVEAL_TRANSITION}
            className="relative overflow-hidden rounded-[1.25rem] border border-[#C9A962]/30 bg-[linear-gradient(135deg,#20211f_0%,#151615_58%,#25231e_100%)] p-7 shadow-[0_24px_80px_rgba(0,0,0,0.28)] sm:p-9"
          >
            <div
              className="absolute right-5 top-4 font-serif text-[8rem] leading-none text-[#C9A962]/10"
              aria-hidden
            >
              &ldquo;
            </div>
            <div className="relative flex h-full flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C9A962]/25 bg-[#C9A962]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-[#e4cf96]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                  Featured client story
                </span>
                <StarRow rating={featured.rating} />
              </div>
              <Quote className="mt-8 h-8 w-8 text-[#C9A962]" aria-hidden />
              {featured.title ? (
                <h3 className="mt-5 text-xl font-semibold text-[#f3efe5] sm:text-2xl">
                  {featured.title}
                </h3>
              ) : null}
              <blockquote
                className={`max-w-2xl text-xl leading-8 text-[#f3efe5] sm:text-2xl sm:leading-9 ${featured.title ? "mt-3" : "mt-5"}`}
              >
                &ldquo;
                {featured.body ||
                  featured.title ||
                  "FLUX3D delivers with care, clarity, and precision."}
                &rdquo;
              </blockquote>
              <div className="mt-9 border-t border-[#f3efe5]/12 pt-5">
                <CustomerIdentity testimonial={featured} />
              </div>
            </div>
          </motion.article>

          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 0, y: 0 }
                : { opacity: 0, y: 28 }
            }
            whileInView={{ opacity: 1, y: 0 }}
            viewport={STUDIO_REVEAL_VIEWPORT}
            transition={{ ...STUDIO_REVEAL_TRANSITION, delay: 0.08 }}
            className="rounded-[1.25rem] border border-white/10 bg-[#f3efe5]/[0.045] p-7 sm:p-9"
          >
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#e4cf96]">
              The FLUX3D standard
            </p>
            <h3 className="mt-4 max-w-md text-2xl font-semibold leading-tight text-[#f3efe5]">
              A premium experience from first file to final delivery.
            </h3>
            <div className="mt-8 space-y-5">
              {[
                [
                  "Clear communication",
                  "Thoughtful guidance before production begins.",
                ],
                [
                  "Precision-focused process",
                  "Every detail is reviewed with the intended use in mind.",
                ],
                [
                  "Reliable follow-through",
                  "A dedicated team stays close to the outcome.",
                ],
              ].map(([heading, detail], index) => (
                <motion.div
                  key={heading}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0, y: 0 }
                      : { opacity: 0, y: 20 }
                  }
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={STUDIO_REVEAL_VIEWPORT}
                  transition={{
                    ...STUDIO_REVEAL_TRANSITION,
                    delay: index * 0.06,
                  }}
                  className="flex gap-4"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#C9A962]/35 bg-[#C9A962]/10 text-xs font-semibold text-[#e4cf96]">
                    0{index + 1}
                  </span>
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      {heading}
                    </h4>
                    <p className="mt-1 text-sm leading-6 text-stone-300">
                      {detail}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>

        {railTestimonials.length > 1 ? (
          <div className="mt-12">
            <motion.div
              initial={
                prefersReducedMotion
                  ? { opacity: 0, y: 0 }
                  : { opacity: 0, y: 24 }
              }
              whileInView={{ opacity: 1, y: 0 }}
              viewport={STUDIO_REVEAL_VIEWPORT}
              transition={STUDIO_REVEAL_TRANSITION}
              className="mb-5 flex items-center justify-between gap-4"
            >
              <div>
                <p className="text-sm font-semibold text-white">
                  More client perspectives
                </p>
                <p className="mt-1 text-sm text-stone-400">
                  Scroll to explore verified experiences.
                </p>
              </div>
              <div className="hidden items-center gap-2 sm:flex">
                <button
                  type="button"
                  onClick={() => scrollRail("previous")}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-white transition hover:border-[#C9A962]/60 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e4cf96]"
                  aria-label="Show previous testimonials"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => scrollRail("next")}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-white transition hover:border-[#C9A962]/60 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e4cf96]"
                  aria-label="Show next testimonials"
                >
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </motion.div>
            <div
              ref={railRef}
              className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 [scrollbar-color:rgba(201,169,98,0.55)_transparent] sm:-mx-8 sm:gap-5 sm:px-8 lg:-mx-10 lg:px-10"
              tabIndex={0}
              aria-label="Additional customer testimonials"
            >
              {railTestimonials.map((testimonial, index) => (
                <ReviewCard
                  key={testimonial.id}
                  testimonial={testimonial}
                  index={index}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
