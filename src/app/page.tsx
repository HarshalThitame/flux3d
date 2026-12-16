import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getSettings } from "@/lib/settings";
import { buildPublicBusinessProfile } from "@/lib/public-business";
import { faqPageJsonLd, makeLocalBusinessJsonLd } from "@/lib/structured-data";
import { getShopHomeData } from "@/lib/shop/public-data";
import { getCspNonce } from "@/lib/csp";
import "./landing-luxury-unified.css";
import TestimonialsSection from "@/components/TestimonialsSection";
import HeroSection from "./landing/HeroSection";
import LandingPageBoundary from "./landing/LandingPageBoundary";
import LandingShopSection from "./landing/LandingShopSection";
import Navbar from "@/components/Navbar";
import LuxuryOfferBanner from "@/components/offers/LuxuryOfferBanner";

export const metadata: Metadata = {
  title: {
    absolute: "Flux3D — 3D Shop and Custom 3D Printing Services in India",
  },
  description:
    "Shop ready-made 3D printed products with live 3D previews, or order custom 3D printing, prototyping, and manufacturing services in India.",
  alternates: {
    canonical: "https://flux3d.in",
  },
};

function toJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function ShopLink() {
  return (
    <section aria-label="3D Shop" className="px-6 py-14 text-center">
      <Link className="studio-link" href="/3d-shop">
        Explore the 3D shop
      </Link>
    </section>
  );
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

async function HomeShop() {
  const data = await getShopHomeData().catch(() => null);
  return data ? <LandingShopSection data={data} /> : <ShopLink />;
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
        <LuxuryOfferBanner />
        <Suspense fallback={<ShopLink />}>
          <HomeShop />
        </Suspense>
        <TestimonialsSection />
        <LandingPageBoundary />
      </main>
    </div>
  );
}
