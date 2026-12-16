import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { CartDiscountTier } from "@/lib/admin/business-settings";
import ScrollReveal from "../landing/ScrollReveal";
import s from "./pricing.module.css";

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
});

export default function BulkDiscounts({
  tiers,
}: {
  tiers: CartDiscountTier[];
}) {
  if (!tiers.length) return null;
  return (
    <section className={`studio-wrap ${s.bulk}`} id="bulk-discounts">
      <ScrollReveal shift={-30}>
        <p className="studio-label">Custom print orders</p>
        <h2>Bulk discounts.</h2>
        <p>
          The highest eligible discount applies once to your print subtotal
          before delivery. Discounts don’t add up across tiers.
        </p>
        <Link href="/instant-quote" className="studio-link">
          Get a batch quote <ArrowUpRight size={16} />
        </Link>
      </ScrollReveal>
      <div>
        {tiers.map(({ minCartValue, discountPercent }, i) => {
          const saving = Math.round(minCartValue * discountPercent) / 100;
          return (
            <ScrollReveal
              key={minCartValue}
              distance={40 + i * 30}
              className={s.tier}
            >
              <strong>{discountPercent}% off</strong>
              <div>
                <h3>From {inr.format(minCartValue)}</h3>
                <p>
                  Save {inr.format(saving)} on {inr.format(minCartValue)}.<br />
                  Pay {inr.format(minCartValue - saving)} before delivery.
                </p>
              </div>
            </ScrollReveal>
          );
        })}
      </div>
    </section>
  );
}
