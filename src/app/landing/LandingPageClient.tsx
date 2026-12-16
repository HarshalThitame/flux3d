"use client";

import WhatsAppIcon from "@/components/ui/WhatsAppIcon";
import { useBusinessSettings } from "@/lib/settings-context";
import ProblemSection from "./ProblemSection";
import HowItWorksSection from "./HowItWorksSection";
import PricingSection from "./PricingSection";
import FAQSection from "./FAQSection";
import FinalCTASection from "./FinalCTASection";
import FooterSection from "./FooterSection";
import "./studio-sections.css";

function FloatingWhatsAppButton() {
  const { settings } = useBusinessSettings();
  const whatsappNumber = (settings.whatsappNumber || "+919623023480").replace(
    /[^0-9]/g,
    "",
  );

  return (
    <a
      href={`https://wa.me/${whatsappNumber}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with Flux 3D on WhatsApp"
      className="floating-whatsapp-button fixed z-50 flex h-12 w-12 items-center justify-center rounded-full border border-[var(--lux-border-gold,rgba(201,169,98,0.35))] bg-[var(--lux-ink,#1C1917)] text-[var(--lux-gold-light,#D4B978)] shadow-[0_18px_44px_rgba(28,25,23,0.28)] transition-all duration-300 hover:scale-105 hover:bg-[var(--lux-gold,#C9A962)] hover:text-white hover:shadow-[0_20px_54px_rgba(201,169,98,0.35)] md:h-14 md:w-14"
    >
      <WhatsAppIcon className="h-5 w-5 md:h-6 md:w-6" />
    </a>
  );
}

export default function LandingPageClient() {
  return (
    <div className="studio-sections">
      <FloatingWhatsAppButton />
      <ProblemSection />
      <HowItWorksSection />
      <PricingSection />
      <FAQSection />
      <FinalCTASection />
      <FooterSection />
    </div>
  );
}
