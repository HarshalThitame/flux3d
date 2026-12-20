import type { Metadata, Viewport } from "next";
import { Playfair_Display, Space_Grotesk } from "next/font/google";
import { getSettings } from "@/lib/settings";
import { FALLBACK_SETTINGS } from "@/lib/settings-fallback";
import {
  makeOrganizationJsonLd,
  makeWebsiteJsonLd,
} from "@/lib/structured-data";
import { getCspNonce } from "@/lib/csp";
import { siteUrl } from "@/lib/site";
import ErrorBoundary from "@/components/ErrorBoundary";
import DeferredTracking from "@/components/DeferredTracking";
import MetaPixel from "@/components/MetaPixel";
import DeferredGoogleAnalytics from "@/components/DeferredGoogleAnalytics";
import CookieConsentBanner from "@/components/CookieConsentBanner";
import MobileBottomBar from "@/components/MobileBottomBar";
import LoadingProvider from "@/components/providers/LoadingProvider";
import ThemeProvider from "@/components/providers/ThemeProvider";
import SmoothScrollProvider from "@/components/providers/SmoothScrollProvider";
import { StudioSession } from "@/components/providers/StudioSession";
import PageTransition from "@/components/providers/PageTransition";
import ClientShellOverlays from "@/components/providers/ClientShellOverlays";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import WebVitalsReporter from "@/components/WebVitalsReporter";
import "./globals.css";
import "./shop-luxury.css";
import "./landing-premium.css";
import "./liquid-morph.css";
import "./flux-spinner.css";

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
  weight: "variable",
});

// Space Grotesk — a premium, geometric sans-serif used for body and
// interface typography across the landing experience. Loaded as a
// single variable font so the full 100–900 weight range renders crisply
// (the existing headings rely on font-black / font-extrabold).
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space",
  display: "swap",
  weight: "variable",
});

const GOOGLE_ANALYTICS_ID = "G-KCK2459TBQ";
const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || "";

const DNS_PREFETCH_ORIGINS = [
  "//www.googletagmanager.com",
  "//www.google-analytics.com",
  "//analytics.google.com",
  "//region1.google-analytics.com",
  "//vitals.vercel-insights.com",
  "//jqgaebdtuasenyojvbsi.supabase.co",
  "//lh3.googleusercontent.com",
  "//avatars.githubusercontent.com",
  "//wa.me",
  "//accounts.google.com",
];

const PRECONNECT_ORIGINS = [
  "https://jqgaebdtuasenyojvbsi.supabase.co",
  "https://www.googletagmanager.com",
];

const ROOT_SETTINGS_BUDGET_MS = 350;
let rootSettingsInFlight: ReturnType<typeof getSettings> | null = null;

function getRootSettingsRequest() {
  if (rootSettingsInFlight) return rootSettingsInFlight;
  const request = getSettings().catch(() => FALLBACK_SETTINGS);
  rootSettingsInFlight = request;
  void request.finally(() => {
    if (rootSettingsInFlight === request) rootSettingsInFlight = null;
  });
  return request;
}

async function getRootSettings() {
  const request = getRootSettingsRequest();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<Awaited<ReturnType<typeof getSettings>>>(
    (resolve) => {
      timeoutId = setTimeout(
        () => resolve(FALLBACK_SETTINGS),
        ROOT_SETTINGS_BUDGET_MS,
      );
    },
  );

  try {
    return await Promise.race([request, fallback]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getRootSettings();
  const name = settings?.brandName || settings?.businessName || "Flux3D";
  const description =
    settings?.metaDescription ||
    settings?.businessDescription ||
    "Flux3D provides custom 3D printing, prototyping, model printing, ready-made products, and related manufacturing services in India.";
  const url = settings?.websiteUrl || "https://flux3d.in";
  // Fallbacks point at the dynamic OG routes (src/app/opengraph-image.tsx /
  // twitter-image.tsx). Note: those routes serve /opengraph-image (no .png).
  const ogImage = settings?.ogImageUrl || "/opengraph-image";
  const twitterImage = settings?.twitterImageUrl || "/twitter-image";
  const keywords = settings?.metaKeywords
    ? settings.metaKeywords.split(",").map((k) => k.trim())
    : FALLBACK_SETTINGS.metaKeywords.split(",").map((k) => k.trim());
  const canonicalUrl = settings?.canonicalUrl || url;
  const robotsIndex = settings?.robotsIndex ?? true;

  return {
    // Centralized so preview/staging deployments emit their own origin
    // (falls back to https://flux3d.in in production).
    metadataBase: new URL(siteUrl),
    title: {
      default:
        settings?.metaTitle ||
        `${name} — Custom 3D Printing and Manufacturing Services in India`,
      template: `%s | ${name}`,
    },
    description,
    keywords,
    authors: [{ name, url }],
    creator: name,
    publisher: name,
    robots: {
      index: robotsIndex,
      follow: robotsIndex,
      googleBot: {
        index: robotsIndex,
        follow: robotsIndex,
        "max-image-preview": "large",
      },
    },
    openGraph: {
      type: "website",
      locale: "en_IN",
      url,
      siteName: name,
      title:
        settings?.metaTitle ||
        `${name} — Custom 3D Printing and Manufacturing Services in India`,
      description,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${name} — Premium 3D Printing India`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title:
        settings?.metaTitle ||
        `${name} — Custom 3D Printing and Manufacturing Services in India`,
      description,
      images: [twitterImage],
    },
    alternates: {
      canonical: canonicalUrl,
    },
    manifest: "/manifest.json",
    icons: {
      // Branding uploads may store oversized images (a 1.4MB PNG was live at
      // one point) — route through the built-in optimizer so the icon ships
      // as a few KB regardless of what's in the DB.
      icon:
        settings?.faviconUrl && settings.faviconUrl !== "/favicon.ico"
          ? `/_next/image?url=${encodeURIComponent(settings.faviconUrl)}&w=48&q=75`
          : "/flux3d-icon.svg",
      // Served by src/app/apple-icon.tsx (file convention)
      apple: "/apple-icon",
    },
    other: {
      "facebook-domain-verification": "2so08kooblq8716z4823mqn6etbbg6",
    },
    ...(process.env.GOOGLE_SITE_VERIFICATION
      ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }
      : {}),
    category: "technology",
  };
}

export async function generateViewport(): Promise<Viewport> {
  const settings = await getRootSettings();
  return {
    width: "device-width",
    initialScale: 1,
    maximumScale: 5,
    userScalable: true,
    themeColor: settings?.primaryColor || "#C9A962",
  };
}

function toJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const nonce = await getCspNonce();
  const settings = await getRootSettings();
  const orgJsonLd = makeOrganizationJsonLd(settings);
  const webJsonLd = makeWebsiteJsonLd(settings);

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      data-theme="light"
      className={`${playfair.variable} ${spaceGrotesk.variable}`}
    >
      <head>
        {PRECONNECT_ORIGINS.map((href) => (
          <link
            key={`preconnect-${href}`}
            rel="preconnect"
            href={href}
            crossOrigin="anonymous"
          />
        ))}
        {DNS_PREFETCH_ORIGINS.map((href) => (
          <link key={`dns-prefetch-${href}`} rel="dns-prefetch" href={href} />
        ))}
        <style>{`
          :root {
            --brand-primary: ${settings.primaryColor || "#6d28d9"};
            --brand-secondary: ${settings.secondaryColor || "#a855f7"};
            --safe-area-top: env(safe-area-inset-top, 0px);
            --safe-area-bottom: env(safe-area-inset-bottom, 0px);
            --safe-area-left: env(safe-area-inset-left, 0px);
            --safe-area-right: env(safe-area-inset-right, 0px);
          }
        `}</style>
      </head>
      <body suppressHydrationWarning>
        {META_PIXEL_ID && <MetaPixel pixelId={META_PIXEL_ID} nonce={nonce} />}
        <script
          nonce={nonce}
          suppressHydrationWarning
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLd(orgJsonLd) }}
        />
        <script
          nonce={nonce}
          suppressHydrationWarning
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLd(webJsonLd) }}
        />
        <ThemeProvider>
          <SmoothScrollProvider>
            <ErrorBoundary>
              <DeferredTracking />
              <LoadingProvider>
                <StudioSession>
                  <PageTransition>{children}</PageTransition>
                </StudioSession>
              </LoadingProvider>
            </ErrorBoundary>
            <MobileBottomBar />
            <ClientShellOverlays />
          </SmoothScrollProvider>
        </ThemeProvider>
        <CookieConsentBanner />
        <DeferredGoogleAnalytics
          measurementId={GOOGLE_ANALYTICS_ID}
          nonce={nonce}
        />
        {process.env.NODE_ENV === "production" && (
          <>
            <Analytics />
            <SpeedInsights />
          </>
        )}
        <WebVitalsReporter />
      </body>
    </html>
  );
}
