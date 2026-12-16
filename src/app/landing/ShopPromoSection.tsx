"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Box, Truck } from "lucide-react";
import ScrollReveal from "./ScrollReveal";

const assurances = [
  { icon: BadgeCheck, label: "Quality checked" },
  { icon: Truck, label: "Delivery in India" },
  { icon: Box, label: "3D previews" },
];

export default function ShopPromoSection() {
  return (
    <section className="studio-shop-promo" aria-labelledby="studio-shop-title">
      <div className="studio-shop-promo__inner">
        <ScrollReveal className="studio-shop-promo__copy" shift={-42}>
          <p className="studio-shop-promo__eyebrow">3D Shop</p>
          <h2 id="studio-shop-title">
            Ready-made
            <br />
            prints.
          </h2>
          <p className="studio-shop-promo__description">
            Shop finished pieces for your desk or home. Rotate selected products
            in 3D to see the details before you buy.
          </p>
          <Link className="studio-shop-promo__button" href="/3d-shop">
            Browse the shop <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
          <ul
            className="studio-shop-promo__assurances"
            aria-label="Shop features"
          >
            {assurances.map(({ icon: Icon, label }) => (
              <li key={label}>
                <Icon size={14} aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </ScrollReveal>
        <ScrollReveal
          className="studio-shop-promo__art"
          shift={60}
          distance={84}
        >
          <Image
            src="/pot.webp"
            alt="Lavender 3D printed vase with a twisting lattice pattern"
            width={480}
            height={720}
            sizes="(min-width: 1000px) 48vw, 94vw"
          />
          <div className="studio-shop-promo__art-shade" />
          <div className="studio-shop-promo__stamp" aria-hidden="true">
            <span>Printed by</span>
            <strong>Flux3D</strong>
          </div>
          <p className="studio-shop-promo__art-caption">
            Lattice vase / Lavender
          </p>
        </ScrollReveal>
      </div>
    </section>
  );
}
