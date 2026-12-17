import Link from "next/link";
import { Check } from "lucide-react";

const steps = ["Cart", "Delivery", "Payment", "Receipt"] as const;

export default function ShopProgress({
  current,
}: {
  current: (typeof steps)[number];
}) {
  const index = steps.indexOf(current);
  return (
    <ol className="shop-progress" aria-label="Checkout progress">
      {steps.map((step, i) => (
        <li
          key={step}
          aria-current={step === current ? "step" : undefined}
          className={i < index ? "complete" : ""}
        >
          <span>{i < index ? <Check size={14} /> : i + 1}</span>
          {i === 0 && index === 1 ? (
            <Link href="/3d-shop/cart">Cart</Link>
          ) : (
            step
          )}
        </li>
      ))}
    </ol>
  );
}
