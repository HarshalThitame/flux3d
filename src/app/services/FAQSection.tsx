import { servicesFaqs } from "@/lib/services-content";
import { Plus } from "lucide-react";
import s from "./services.module.css";

export default function FAQSection() {
  return (
    <section className={s.faq}>
      <h2>FAQs.</h2>
      <div>
        {servicesFaqs.map(({ question, answer }) => (
          <details key={question}>
            <summary>
              {question}
              <Plus size={22} />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
