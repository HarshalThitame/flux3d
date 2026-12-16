import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import ScrollReveal from "./ScrollReveal";

const checks = [
  [
    "Design review",
    "We check thin walls, unsupported edges and the best angle for printing.",
  ],
  [
    "Material selection",
    "We’ll recommend a material based on how strong, flexible or smooth the part needs to be.",
  ],
  [
    "Fit testing",
    "Try one part first. Adjust the fit before you order a batch.",
  ],
];
export default function ProblemSection() {
  return (
    <section className="premium-band studio-checks">
      <div className="studio-wrap studio-columns">
        <ScrollReveal shift={-42}>
          <p className="studio-label">Why Flux3D</p>
          <h2>
            Get the
            <br />
            details right.
          </h2>
          <Link href="/instant-quote" className="studio-link">
            Upload a model <ArrowUpRight size={16} />
          </Link>
        </ScrollReveal>
        <div>
          {checks.map(([title, copy], index) => (
            <ScrollReveal
              key={title}
              className="studio-row"
              shift={50}
              distance={28}
            >
              <span>0{index + 1}</span>
              <div>
                <h3>{title}</h3>
                <p>{copy}</p>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
