import type { Metadata } from "next";
export const revalidate = 300;
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Plus, Layers } from "lucide-react";
import RecentlyViewedDynamic from "@/components/shop/RecentlyViewedDynamic";
import ShopShell from "@/components/shop/ShopShell";
import ShopCategoryShelves from "@/components/shop/ShopCategoryShelves";
import LuxuryOfferBanner from "@/components/offers/LuxuryOfferBanner";
import { getShopCategories, listAllShopProducts } from "@/lib/shop/public-data";
import { buildShopHomeShelves } from "@/lib/shop/home-shelves";

import { absoluteUrl } from "@/lib/site";
import { getCspNonce } from "@/lib/csp";
import type { ShopPublicProduct } from "@/lib/shop/public-types";

export const metadata: Metadata = {
  title: "3D Shop — Flux3D",
  description: "Handpicked, ready-to-ship 3D printed products from Flux3D.",
  alternates: { canonical: "/3d-shop" },
  openGraph: {
    title: "3D Shop — Flux3D",
    description: "Handpicked, ready-to-ship 3D printed products from Flux3D.",
    url: absoluteUrl("/3d-shop"),
    type: "website",
  },
};

function toJsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function makeItemListSchema(products: ShopPublicProduct[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: products.map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: absoluteUrl(`/3d-shop/product/${product.slug}`),
      name: product.name,
    })),
  };
}

export default async function ShopHomePage() {
  const nonce = await getCspNonce();
  const [categories, allProducts] = await Promise.all([
    getShopCategories(),
    listAllShopProducts(),
  ]);
  const shelves = buildShopHomeShelves(
    categories,
    allProducts,
    allProducts.length,
  );
  const markers = [
    { slug: "vase-collection", x: 58, y: 54 },
    { slug: "home-decor", x: 71, y: 65 },
    { slug: "lighting-lamps", x: 84, y: 28 },
  ];
  return (
    <ShopShell transparentNav>
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toJsonLd(makeItemListSchema(allProducts)),
        }}
      />
      <LuxuryOfferBanner />
      <main className="storefront">
        <section className="store-hero">
          <div className="store-scene">
            <Image
              src="/studio/shop-collection.webp"
              alt="Golden spiral vase, cobalt dog sculpture and pleated table lamp"
              fill
              priority
              sizes="(max-width: 720px) 190vw, 94vw"
            />
            {markers.map(({ slug, x, y }) => {
              const category = categories.find((item) => item.slug === slug);
              return (
                category && (
                  <Link
                    key={slug}
                    href={`/3d-shop/category/${slug}`}
                    className="store-pin"
                    style={{ left: x + "%", top: y + "%" }}
                    aria-label={`Explore ${category.name}`}
                  >
                    <Plus size={19} />
                    <span>{category.name}</span>
                  </Link>
                )
              );
            })}
          </div>
          <div className="store-intro">
            <div>
              <Layers size={18} /> Printed in India
            </div>
            <h1>3D Shop</h1>
            <p>
              Discover 3D printed lighting, sculptural décor and everyday
              essentials for your space.
            </p>
            <a className="store-button" href="#shop-products">
              Shop collection <ArrowUpRight size={19} />
            </a>
          </div>
        </section>
        <ShopCategoryShelves shelves={shelves} />
        <RecentlyViewedDynamic />
        <section className="store-custom">
          <h2>Have your own design?</h2>
          <Link className="store-button" href="/quote">
            Get a custom quote <ArrowUpRight size={18} />
          </Link>
        </section>
      </main>
    </ShopShell>
  );
}
