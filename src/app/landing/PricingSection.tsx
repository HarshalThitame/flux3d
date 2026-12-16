import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import ScrollReveal from "./ScrollReveal";

const pricingCards = [
  {
    title: "Custom prints",
    subtitle: "Custom quote",
    description:
      "Your price depends on the model, material, finish and number of parts.",
    points: [
      "Design review before payment",
      "Single parts or batches",
      "Finishing costs included in your quote",
    ],
  },
  {
    title: "Shop orders",
    subtitle: "Listed prices",
    description:
      "Each product page shows the price for that design. Choose your options and check the total.",
    points: ["Order online", "Shipping shown at checkout", "Pay in INR"],
  },
  {
    title: "Delivery",
    subtitle: "Shipping costs",
    description:
      "Check the delivery estimate and shipping cost in your quote or at checkout.",
    points: [
      "Supported PIN codes in India",
      "Tracking shared when available",
      "Email and phone support",
    ],
  },
];

export default function PricingSection() {
  return (
    <section className="premium-band studio-pricing">
      <div className="studio-wrap">
        <ScrollReveal shift={-40}>
          <p className="studio-label">Pricing</p>
          <h2>What you’ll pay.</h2>
        </ScrollReveal>
        <div className="studio-rates">
          {pricingCards.map((card, i) => (
            <ScrollReveal
              key={card.title}
              distance={46 + i * 36}
              className="studio-rate"
            >
              <p className="studio-label">
                0{i + 1} / {card.subtitle}
              </p>
              <h3>{card.title}</h3>
              <p>{card.description}</p>
              <ul>
                {card.points.map((point) => (
                  <li key={point}>
                    <Check size={16} />
                    {point}
                  </li>
                ))}
              </ul>
            </ScrollReveal>
          ))}
        </div>
        <div className="studio-terms">
          <p>
            You can review taxes, delivery charges and refund terms before you
            pay.
          </p>
          <Link className="studio-link" href="/contact">
            Ask about pricing <ArrowUpRight size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}
