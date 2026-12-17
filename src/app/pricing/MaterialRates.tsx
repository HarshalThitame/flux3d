import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import ScrollReveal from "../landing/ScrollReveal";
import s from "./pricing.module.css";

export type MaterialRate = {
  id: string;
  summary: string;
  recommendedFor: string;
  colors: string[];
  name: string;
  price_per_gram: number;
  density: number | null;
  machine_rate: number | null;
};

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
export const price = (value: number) => rupees.format(value);

export default function MaterialRates({
  materials,
  selected,
  onSelect,
  grams,
  changeWeight,
}: {
  materials: MaterialRate[];
  selected: number;
  onSelect: (index: number) => void;
  grams: number;
  changeWeight: (weight: number) => void;
}) {
  const [hours, setHours] = useState(2);
  const material = materials[selected];
  const plastic = material?.price_per_gram * grams;
  const time = (material?.machine_rate ?? 0) * hours;
  return (
    <section id="material-rates" className={`premium-band ${s.rates}`}>
      <div className="studio-wrap">
        <ScrollReveal shift={-36}>
          <p className="studio-label">Material rates / INR</p>
          <h2>Compare materials.</h2>
        </ScrollReveal>
        {materials.length ? (
          <>
            <div className={s.compare}>
              <p>
                Compare the same weight across materials. Printer time is billed
                separately, based on how long your part takes to print.
              </p>
              <label>
                Material weight
                <input
                  aria-label="Comparison weight in grams"
                  type="range"
                  min="10"
                  max="250"
                  value={grams}
                  onChange={(e) => changeWeight(e.currentTarget.valueAsNumber)}
                />
                <strong>{grams} g</strong>
              </label>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Material</th>
                  <th>Density</th>
                  <th>Printer / hr</th>
                  <th>Per gram</th>
                  <th>For {grams} g</th>
                </tr>
              </thead>
              <tbody>
                {materials.map((m) => (
                  <tr key={m.name}>
                    <th scope="row">
                      {m.name}
                      {m.colors.length > 0 ? (
                        <small>{m.colors.join(", ")}</small>
                      ) : null}
                    </th>
                    <td>{m.density == null ? "—" : m.density + " g/cm³"}</td>
                    <td>
                      {m.machine_rate == null
                        ? "On request"
                        : price(m.machine_rate)}
                    </td>
                    <td>{price(m.price_per_gram)}</td>
                    <td>{price(m.price_per_gram * grams)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="studio-terms">
              <p>
                The last column covers base material only. Your file determines
                the full print price.
              </p>
              <Link className="studio-link" href="/materials">
                Material guide <ArrowUpRight size={16} />
              </Link>
            </div>
            {material.machine_rate == null ? (
              <div className={s.breakdown}>
                <div>
                  <h3>Printing with {material.name}?</h3>
                  <p>
                    {grams} g costs {price(plastic)} in material. Send your file
                    and quantity for printer time and a full quote.
                  </p>
                  <Link className="studio-link" href="/contact">
                    Request a {material.name} quote <ArrowUpRight size={16} />
                  </Link>
                </div>
                <div className={s.options}>
                  <select
                    aria-label="Example material"
                    value={selected}
                    onChange={(e) => onSelect(Number(e.target.value))}
                  >
                    {materials.map((m, i) => (
                      <option key={m.name} value={i}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <ScrollReveal className={s.breakdown}>
                <div>
                  <p className="studio-label">Worked example</p>
                  <h3>What does printer time add?</h3>
                  <div className={s.options}>
                    <select
                      aria-label="Example material"
                      value={selected}
                      onChange={(e) => onSelect(Number(e.target.value))}
                    >
                      {materials.map((m, i) => (
                        <option key={m.name} value={i}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Example printer time"
                      value={hours}
                      onChange={(e) => setHours(Number(e.target.value))}
                    >
                      {[1, 2, 3, 4, 6, 8, 12].map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? "hour" : "hours"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p>
                    Try different print times for the same weight. Your file
                    determines the actual hours. This example excludes overhead,
                    finishing, discounts, taxes and delivery.
                  </p>
                </div>
                <div>
                  <div className={s.bar} aria-hidden="true">
                    <div
                      style={{
                        width: (100 * plastic) / (plastic + time) + "%",
                      }}
                    />
                  </div>
                  <dl>
                    <div>
                      <dt>
                        {grams} g of {material.name}
                      </dt>
                      <dd>{price(plastic)}</dd>
                    </div>
                    <div>
                      <dt>
                        {hours} h × {price(material.machine_rate)}
                      </dt>
                      <dd>{price(time)}</dd>
                    </div>
                    <div>
                      <dt>Material + time</dt>
                      <dd>{price(plastic + time)}</dd>
                    </div>
                  </dl>
                </div>
              </ScrollReveal>
            )}
          </>
        ) : (
          <p>
            Live rates are unavailable right now.{" "}
            <Link className="studio-link" href="/contact">
              Request prices <ArrowUpRight size={16} />
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
