import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getSettings } from "@/lib/settings";
import { buildPublicBusinessProfile } from "@/lib/public-business";
import { faqPageJsonLd, makeLocalBusinessJsonLd } from "@/lib/structured-data";
import { getCspNonce } from "@/lib/csp";
import "./landing-luxury-unified.css";
import TestimonialsSection from "@/components/TestimonialsSection";
import HeroSection from "./landing/HeroSection";
import IndustrialAssembly from "./landing/IndustrialAssembly";
import LandingPageBoundary from "./landing/LandingPageBoundary";
import ShopPromoSection from "./landing/ShopPromoSection";
import Navbar from "@/components/Navbar";
import LuxuryOfferBanner from "@/components/offers/LuxuryOfferBanner";

export const metadata: Metadata = {
  title: {
    absolute: "Flux3D | Custom 3D Printing and Ready-Made Products in India",
  },
  description:
    "Upload a model for a custom 3D printing quote, order a prototype or shop ready-made prints. Delivery to supported PIN codes across India.",
  alternates: {
    canonical: "https://flux3d.in",
  },
};

function toJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

async function HomeStructuredData() {
  const [nonce, settings] = await Promise.all([getCspNonce(), getSettings()]);
  const profile = buildPublicBusinessProfile(settings);
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      makeLocalBusinessJsonLd(settings),
      // NOTE: no WebSite entity here — the root layout already emits one
      // (with SearchAction) on every page; duplicating it creates two
      // WebSite entities in Google's understanding of the site.
      {
        "@type": "Service",
        name: "Custom 3D Printing",
        provider: { "@type": "Organization", name: profile.legalName },
        areaServed: "IN",
        serviceType: "Custom 3D Printing",
      },
    ],
  };

  return (
    <>
      <script
        nonce={nonce}
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: toJsonLd(structuredData) }}
      />
      <script
        nonce={nonce}
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: toJsonLd(faqPageJsonLd) }}
      />
    </>
  );
}

export default function Home() {
  return (
    <div className="public-shell studio-home">
      <Suspense fallback={null}>
        <HomeStructuredData />
      </Suspense>
      <Suspense
        fallback={
          <nav className="navbar" aria-label="Main navigation">
            <Link className="studio-brand" href="/">
              Flux3D
            </Link>
            <Link className="nav-link" href="/services">
              Services
            </Link>
          </nav>
        }
      >
        <Navbar transparent />
      </Suspense>
      <main>
        <HeroSection />
        <IndustrialAssembly />
        <LuxuryOfferBanner />
        <ShopPromoSection />
        <TestimonialsSection />
        <LandingPageBoundary />
      </main>
    </div>
  );
}
