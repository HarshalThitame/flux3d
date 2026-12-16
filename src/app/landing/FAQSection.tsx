"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import ScrollReveal from "./ScrollReveal";

import { faqs } from "@/lib/landing-faqs";

export default function FAQSection({
  questions = faqs,
}: {
  questions?: readonly { q: string; a: string }[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="premium-band studio-questions">
      <div className="studio-wrap studio-columns">
        <div className="studio-question-title">
          <ScrollReveal shift={-36}>
            <p className="studio-label">FAQ</p>
            <h2>
              Common
              <br /> questions.
            </h2>
          </ScrollReveal>
        </div>
        <div>
          {questions.map(({ q, a }, i) => (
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
