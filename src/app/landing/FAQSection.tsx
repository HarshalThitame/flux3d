"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import ScrollReveal from "./ScrollReveal";

const faqs = [
  {
    q: "How do I request a quote?",
    a: "Share your design file or product requirement through the website or contact page. We review the material, colour, quantity, finish and delivery needs before confirming the price.",
  },
  {
    q: "What products do you sell?",
    a: "Flux 3D sells custom 3D printing services, model printing, prototyping, related manufacturing services, and ready-made products where they are listed.",
  },
  {
    q: "What happens after I place an order?",
    a: "Your order is reviewed, the final specifications are confirmed, payment is verified, and production begins only after approval or payment confirmation, depending on the order type.",
  },
  {
    q: "What materials are available?",
    a: "Available materials are listed on the materials and product pages when present. If your project needs a different material or finish, contact us for a review.",
  },
  {
    q: "How do I pay?",
    a: "Payments are shown in INR before checkout and processed through the configured payment gateway. Order confirmation only happens after server-side payment verification.",
  },
  {
    q: "Is my design file kept confidential?",
    a: "We use design files only for quoting, review and order production. Sensitive files are handled under the published privacy policy and only shared with the people needed to fulfill the order.",
  },
  {
    q: "Do you offer bulk pricing?",
    a: "Bulk and repeat orders can be quoted separately. Contact us with the quantity and specifications and we will review the request.",
  },
  {
    q: "What if my print comes out wrong?",
    a: "If the issue is caused by Flux 3D or by damage in transit, we review the case and may reprint, replace, repair, partially refund or fully refund according to the published policies.",
  },
  {
    q: "Where do you deliver?",
    a: "Delivery is available across serviceable locations in India. International shipping is not offered unless confirmed separately in writing.",
  },
];

export default function FAQSection() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="premium-band studio-questions">
      <div className="studio-wrap studio-columns">
        <div className="studio-question-title">
          <ScrollReveal shift={-36}>
            <p className="studio-label">FAQ</p>
            <h2>
              Questions?
              <br />
              We’ve got
              <br />
              clear answers.
            </h2>
          </ScrollReveal>
        </div>
        <div>
          {faqs.map(({ q, a }, i) => (
            <ScrollReveal className="studio-question" key={q} distance={0}>
              <h3>
                <button
                  type="button"
                  aria-expanded={open === i}
                  aria-controls={"studio-answer-" + i}
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  {q}
                  <Plus size={22} />
                </button>
              </h3>
              <div id={"studio-answer-" + i} aria-hidden={open !== i}>
                <div>
                  <p>{a}</p>
                </div>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
