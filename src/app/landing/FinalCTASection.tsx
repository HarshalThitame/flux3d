"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import WhatsAppIcon from "@/components/ui/WhatsAppIcon";
import { useBusinessSettings } from "@/lib/settings-context";
import ScrollReveal from "./ScrollReveal";

export default function FinalCTASection({
  quote = false,
}: {
  quote?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "start 0.48"],
  });
  const wipe = useTransform(
    scrollYProgress,
    [0, 1],
    [
      "inset(0% 8% 0% 8% round 12vw 12vw 0 0)",
      "inset(0% 0% 0% 0% round 0vw 12vw 0 0)",
    ],
  );
  const { settings } = useBusinessSettings();
  const email =
    settings.supportEmail || settings.primaryEmail || "flux3d.in@gmail.com";
  const phone = (settings.whatsappNumber || "+919623023480").replace(
    /[^0-9]/g,
    "",
  );
  return (
    <motion.section
      ref={ref}
      className="premium-band studio-contact"
      style={{ clipPath: reduced ? "none" : wipe }}
    >
      <div className="studio-wrap">
        <ScrollReveal shift={-70}>
          <p className="studio-label">Custom orders</p>
          <h2>
            Let’s print
            <br />
            your idea.
          </h2>
        </ScrollReveal>
        <ScrollReveal className="studio-contact-links" shift={50}>
          <p>
            Have a file ready? Send it for a quote. If you’re still working on
            the design, a sketch and rough dimensions are enough to start.
          </p>
          <Link
            className="studio-link"
            href={quote ? "/instant-quote" : "/contact"}
          >
            {quote ? "Get a quote" : "Contact us"} <ArrowUpRight size={16} />
          </Link>
          <a
            className="studio-link"
            href={"https://wa.me/" + phone}
            target="_blank"
            rel="noopener noreferrer"
          >
            Chat on WhatsApp <WhatsAppIcon className="h-4 w-4" />
          </a>
          <a className="studio-email" href={"mailto:" + email}>
            {email}
          </a>
        </ScrollReveal>
      </div>
    </motion.section>
  );
}
