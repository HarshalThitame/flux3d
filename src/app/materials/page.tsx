import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import "../landing-luxury-unified.css";
import "../landing/printer-studio.css";
import "../landing/studio-sections.css";
import FAQSection from "../landing/FAQSection";
import FinalCTASection from "../landing/FinalCTASection";
import FooterSection from "../landing/FooterSection";
import { getMaterialRates, includeEnquiryRates } from "../pricing/rates";
import MaterialsPageClient from "./MaterialsPageClient";

export const metadata: Metadata = {
  title: { absolute: "3D Printing Materials & Filament Prices | Flux3D" },
  description:
    "Compare PLA, PLA+, PETG, Silk PLA, ABS, ASA and TPU by use, finish and cost per gram. Estimate the material cost of your 3D print.",
  alternates: { canonical: "/materials" },
};

const questions = [
  {
    q: "Which filament should I start with?",
    a: "For an indoor model, start with PLA. For a part you’ll handle often, consider PLA+ or PETG. Tell us if the part needs to bend, sit in the sun or fit another component.",
  },
  {
    q: "Can I request a brand or colour?",
    a: "Yes. The reels are illustrative examples. Send the brand, shade and finish you want before ordering so we can check availability and confirm the price.",
  },
  {
    q: "How do I find my print’s weight?",
    a: "If you have sliced the model, use the filament weight in grams, including supports. Otherwise upload your file for a quote. Wall thickness and the amount of plastic inside the part both affect the weight.",
  },
  {
    q: "What does the price per gram cover?",
    a: "It covers the base material. Printer time, print settings, finishing, order minimums and delivery can change the final amount. Ask us about enquiry materials before placing an order.",
  },
  {
    q: "Can you improve the surface finish?",
    a: "Fine layer lines are normal on filament prints. Ask about sanding, priming or painting for display pieces, or threaded inserts for parts you’ll assemble repeatedly. Tell us which surfaces need to stay dimensionally accurate.",
  },
];

export default async function MaterialsPage() {
  const rows = await getMaterialRates();
  return (
    <div className="public-shell studio-home">
      <Navbar transparent />
      <main className="studio-sections">
        <MaterialsPageClient rates={includeEnquiryRates(rows)} />
        <FAQSection questions={questions} />
        <FinalCTASection quote />
      </main>
      <div className="studio-sections">
        <FooterSection />
      </div>
    </div>
  );
}
