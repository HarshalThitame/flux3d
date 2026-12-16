import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import ScrollReveal from "./ScrollReveal";

const checks = [
  [
    "Geometry",
    "We check wall thickness, overhangs and print orientation before the first layer.",
  ],
  [
    "Material",
    "Tell us how the part will be used. We’ll help you choose the right balance of strength, flexibility and finish.",
  ],
  [
    "Fit",
    "Start with one prototype. Check the fit and refine the design before ordering a batch.",
  ],
];
export default function ProblemSection() {
  return (
    <section className="premium-band studio-checks">
      <div className="studio-wrap studio-columns">
        <ScrollReveal shift={-42}>
          <p className="studio-label">Why Flux3D</p>
          <h2>
            One part
            <br />
            before a<br />
            full run.
          </h2>
          <Link href="/instant-quote" className="studio-link">
            Start with one file <ArrowUpRight size={16} />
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
