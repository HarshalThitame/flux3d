import HowItWorksSection from "../landing/HowItWorksSection";

export default function QuoteDrivers({
  minimum,
  threshold,
  delivery,
}: {
  minimum: number;
  threshold: number;
  delivery: number;
}) {
  const steps = [
    [
      "Material and supports",
      "Your file tells us how much plastic the part needs. Thicker walls, denser interiors and temporary supports all add grams.",
    ],
    [
      "Printer time",
      "A two-hour print costs twice as much in machine time as a one-hour print at the same hourly rate. Finer layers usually take longer.",
    ],
    [
      "Finish and quantity",
      "Choose a raw print or add sanding and painting. Enter the number of copies to see any eligible batch discount.",
    ],
    [
      "Print subtotal",
      "The quote includes production costs and workshop overhead." +
        (minimum > 0
          ? ` After discounts, the minimum print charge is ₹${minimum} before delivery.`
          : ""),
    ],
    [
      "Delivery and total",
      (delivery > 0 && threshold > 0
        ? `Standard delivery is ₹${delivery} below ₹${threshold} and free from ₹${threshold} on eligible custom quotes.`
        : "Check delivery availability for your PIN code.") +
        " Review shipping, applicable taxes and the final total before payment.",
    ],
  ];
  return <HowItWorksSection pricing steps={steps} />;
}
