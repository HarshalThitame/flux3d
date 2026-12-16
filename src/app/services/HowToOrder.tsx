import { orderSteps } from "@/lib/services-content";
import ScrollReveal from "../landing/ScrollReveal";
import s from "./services.module.css";

export default function HowToOrder() {
  return (
    <section className={s.order}>
      <h2>How to order.</h2>
      <div>
        {orderSteps.map((step) => (
          <ScrollReveal key={step.step}>
            <small>{step.step}</small>
            <h3>{step.title}</h3>
            <p>{step.description}</p>
          </ScrollReveal>
        ))}
      </div>
    </section>
  );
}
