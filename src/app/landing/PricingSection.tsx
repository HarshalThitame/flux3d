import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import ScrollReveal from "./ScrollReveal";

const pricingCards = [
  {
    title: "Custom 3D Printing",
    subtitle: "Quoted after file review",
    description:
      "Send your model or sketch. We’ll quote the material, finish and quantity you need.",
    points: [
      "File review before payment",
      "Suitable for prototypes and custom parts",
      "No surprise finishing charges",
    ],
  },
  {
    title: "Ready-Made Products",
    subtitle: "Price shown on the product page",
    description:
      "Browse finished designs in the shop. Each listing shows the product price before checkout.",
    points: [
      "Order directly from the shop",
      "Shipping shown before payment",
      "Payment confirmation at checkout",
    ],
  },
  {
    title: "Shipping and Support",
    subtitle: "Shared before dispatch",
    description:
      "Shipping charges and delivery estimates are displayed before payment or included in the approved quotation.",
    points: [
      "Delivery to serviceable PIN codes in India",
      "Tracking shared when available",
      "Contact support by email or phone",
    ],
  },
];

export default function PricingSection() {
  return (
    <section className="premium-band studio-pricing">
      <div className="studio-wrap">
        <ScrollReveal shift={-40}>
          <p className="studio-label">Pricing</p>
          <h2>
            Clear pricing starts
            <br />
            with your order.
          </h2>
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
            Review the price, taxes, delivery charges and refund terms before
            payment.
          </p>
          <Link className="studio-link" href="/contact">
            Request a quote <ArrowUpRight size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}
