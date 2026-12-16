import { faqs } from "@/lib/landing-faqs";
import { absoluteUrl, siteUrl } from "@/lib/site";
import type { BusinessSettings } from "@/lib/admin/business-settings";
import { FALLBACK_SETTINGS } from "@/lib/settings-fallback";

const fallback = FALLBACK_SETTINGS;

export function makeOrganizationJsonLd(settings: BusinessSettings) {
  const publicUrl = settings.websiteUrl || siteUrl;
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name:
      settings.legalBusinessName ||
      settings.businessName ||
      fallback.businessName,
    url: publicUrl,
    logo: settings.logoUrl
      ? absoluteUrl(settings.logoUrl)
      : absoluteUrl("/logo.webp"),
    email: settings.primaryEmail || fallback.primaryEmail,
    areaServed: settings.country || "India",
    telephone: settings.primaryPhone || fallback.primaryPhone,
  };
}

export function makeWebsiteJsonLd(settings: BusinessSettings) {
  const publicUrl = settings.websiteUrl || siteUrl;
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${publicUrl}/#website`,
    name: settings.businessName || fallback.businessName,
    url: publicUrl,
    description: settings.businessDescription || fallback.businessDescription,
    publisher: {
      "@type": "Organization",
      name:
        settings.legalBusinessName ||
        settings.businessName ||
        fallback.businessName,
    },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: absoluteUrl("/3d-shop/search") + "?q={search_term_string}",
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function makeLocalBusinessJsonLd(settings: BusinessSettings) {
  const addressParts = [settings.addressLine1, settings.addressLine2]
    .filter(Boolean)
    .join(", ");
  const sameAs = [
    settings.instagramUrl,
    settings.facebookUrl,
    settings.linkedinUrl,
    settings.twitterUrl,
    settings.youtubeUrl,
    settings.threadsUrl,
    settings.pinterestUrl,
    settings.githubUrl,
    settings.websiteUrl,
  ].filter(Boolean);

  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name:
      settings.legalBusinessName ||
      settings.businessName ||
      fallback.businessName,
    image: settings.logoUrl
      ? absoluteUrl(settings.logoUrl)
      : absoluteUrl("/logo.webp"),
    url: siteUrl,
    description: settings.businessDescription || fallback.businessDescription,
    telephone: settings.primaryPhone || fallback.primaryPhone,
    email: settings.primaryEmail || fallback.primaryEmail,
    address: {
      "@type": "PostalAddress",
      streetAddress:
        addressParts ||
        `${fallback.addressLine1}, ${fallback.city}, ${fallback.state}`,
      addressLocality: settings.city || fallback.city,
      addressRegion: settings.state || fallback.state,
      postalCode: settings.postalCode || fallback.postalCode,
      addressCountry: "IN",
    },
    areaServed: [{ "@type": "Country", name: "India" }],
    serviceType: [
      "Custom 3D Printing",
      "Rapid Prototyping",
      "Ready-Made 3D Products",
      "Custom Manufacturing",
    ],
    priceRange: "Quotation based",
    openingHours: settings.businessHours || undefined,
    sameAs:
      sameAs.length > 0
        ? sameAs
        : [
            fallback.instagramUrl,
            fallback.linkedinUrl,
            fallback.twitterUrl,
          ].filter(Boolean),
  };
}

export const faqPageJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map(({ q, a }) => ({
    "@type": "Question",
    name: q,
    acceptedAnswer: { "@type": "Answer", text: a },
  })),
};
