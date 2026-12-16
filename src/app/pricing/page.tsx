import type { Metadata } from "next";
import "../landing-luxury-unified.css";

import Navbar from "@/components/Navbar";
import { getCspNonce } from "@/lib/csp";
import { absoluteUrl } from "@/lib/site";
import { getSettings } from "@/lib/settings";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  pricingFaqs,
  pricingPageMeta,
  workflowSteps,
} from "@/lib/pricing-content";
import "../landing/printer-studio.css";
import "../landing/studio-sections.css";
import PricingHero from "./PricingHero";
import BulkDiscounts from "./BulkDiscounts";
import QuoteDrivers from "./QuoteDrivers";
import type { MaterialRate } from "./MaterialRates";
import FAQSection from "../landing/FAQSection";
import FinalCTASection from "../landing/FinalCTASection";
import FooterSection from "../landing/FooterSection";

export const metadata: Metadata = {
  title: {
    absolute: pricingPageMeta.title,
  },
  description: pricingPageMeta.description,
  keywords: [
    "3D printing price India",
    "3D printing cost per gram",
    "PLA printing price",
    "3D printing rates per gram",
    "custom 3D printing quote",
    "3D printing price list",
    "bulk 3D printing pricing",
  ],
  alternates: {
    canonical: "/pricing",
  },
  openGraph: {
    title: pricingPageMeta.title,
    description: pricingPageMeta.description,
    url: absoluteUrl("/pricing"),
    siteName: "Flux3D",
    type: "website",
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: pricingPageMeta.title,
    description: pricingPageMeta.description,
  },
};

// A listed material can be priced by enquiry before it has a machine profile.
const publishedRates = [
  ["PLA", 3.4],
  ["PETG", 4],
  ["ABS", 6],
  ["ASA", 7],
  ["TPU", 7.5],
] as const;

function includeEnquiryRates(rows: MaterialRate[]): MaterialRate[] {
  const remaining = new Map(
    rows.map((row) => [row.name.trim().toUpperCase(), row]),
  );
  const primary = publishedRates.map(([name, price_per_gram]) => {
    const configured = remaining.get(name);
    remaining.delete(name);
    return (
      configured ?? { name, price_per_gram, density: null, machine_rate: null }
    );
  });
  return [...primary, ...remaining.values()];
}

async function getMaterialRates(): Promise<MaterialRate[]> {
  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("materials")
      .select("name, price_per_gram, density, machine_rate")
      .order("price_per_gram", { ascending: true });

    if (error) {
      console.error("[pricing] Failed to load material rates:", error);
      return [];
    }

    return ((data ?? []) as MaterialRate[]).filter(
      (material) =>
        material.name &&
        Number.isFinite(material.price_per_gram) &&
        material.price_per_gram > 0,
    );
  } catch (error) {
    console.error("[pricing] Failed to load material rates:", error);
    return [];
  }
}

function buildPricingJsonLd(materials: MaterialRate[]) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: absoluteUrl("/"),
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "Pricing",
            item: absoluteUrl("/pricing"),
          },
        ],
      },
      ...(materials.length > 0
        ? [
            {
              "@type": "OfferCatalog",
              name: "Flux3D 3D Printing Material Rates",
              url: absoluteUrl("/pricing#material-rates"),
              itemListElement: materials.map((material, index) => ({
                "@type": "Offer",
                position: index + 1,
                itemOffered: {
                  "@type": "Service",
                  name: `${material.name} 3D Printing`,
                  serviceType: "Custom 3D Printing",
                },
                priceCurrency: "INR",
                priceSpecification: {
                  "@type": "UnitPriceSpecification",
                  price: material.price_per_gram,
                  priceCurrency: "INR",
                  unitText: "Gram",
                  valueAddedTaxIncluded: false,
                },
                areaServed: {
                  "@type": "Country",
                  name: "India",
                },
                seller: {
                  "@type": "Organization",
                  name: "Flux3D",
                  url: absoluteUrl("/"),
                },
              })),
            },
          ]
        : []),
      {
        "@type": "HowTo",
        name: "How Flux3D quotes a 3D printing order",
        step: workflowSteps.map((step, index) => ({
          "@type": "HowToStep",
          position: index + 1,
          text: step,
        })),
      },
      {
        "@type": "FAQPage",
        mainEntity: pricingFaqs.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
      },
    ],
  };
}

// Live material rates are rendered server-side on every request; a static
// prerender would either fail on cookies() or serve stale rates.
export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const [rows, settings, nonce] = await Promise.all([
    getMaterialRates(),
    getSettings(),
    getCspNonce(),
  ]);

  const materials = includeEnquiryRates(rows);
  return (
    <div className="public-shell studio-home">
      <Navbar transparent />
      <script
        nonce={nonce}
        suppressHydrationWarning
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(buildPricingJsonLd(materials)).replace(
            /</g,
            "\\u003c",
          ),
        }}
      />
      <main className="studio-sections">
        <PricingHero materials={materials} />
        {settings.cartDiscountEnabled && (
          <BulkDiscounts tiers={settings.cartDiscountTiers} />
        )}
        <QuoteDrivers
          minimum={settings.minimumOrderValue}
          threshold={settings.deliveryChargeThreshold}
          delivery={settings.defaultDeliveryCharge}
        />
        <FAQSection
          questions={pricingFaqs.map(({ question, answer }) => ({
            q: question,
            a: answer,
          }))}
        />
        <FinalCTASection quote />
      </main>
      <div className="studio-sections">
        <FooterSection />
      </div>
    </div>
  );
}
