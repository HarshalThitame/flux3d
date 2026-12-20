import { StudioBack } from "@/components/providers/StudioSession";
import "@/app/print-journey.css";
import { guestCheckoutEnabled } from "@/lib/quote/guest-controls";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { guestCart } from "@/lib/quote/studio-guest-cart";
import { projectItems } from "@/lib/cart/studio-project";
import { studioPaymentsAvailable } from "@/lib/payments/studio-mode";
import { Payment } from "./Payment";

export const metadata = {
  title: "Guest checkout · Flux3D",
  robots: { index: false, follow: false },
};
export default async function GuestCheckout({
  searchParams,
}: {
  searchParams: Promise<{ project?: string; purchase?: string }>;
}) {
  const { project, purchase } = await searchParams;
  const cart = await guestCart();
  if (!cart || !(await guestCheckoutEnabled())) redirect("/cart");
  let contents;
  if (purchase) {
    const { data } = await createAdminSupabaseClient()
      .from("studio_guest_purchases")
      .select("amount,paid_at,plates")
      .eq("session_id", cart.session)
      .eq("id", purchase)
      .maybeSingle();
    if (!data) redirect("/cart");
    contents = (
      <>
        <p className="mb-6">
          {data.plates.length} plates · ₹{(data.amount / 100).toFixed(2)} ·{" "}
          {data.paid_at ? "Paid" : "Payment pending"}
        </p>
        <Payment ids={[]} purchase={purchase} paid={!!data.paid_at} />
      </>
    );
  } else {
    const items = projectItems(
      cart.rows.map((row) => row.plate.item),
      Array.isArray(project) ? "" : project,
    );
    if (!items.length) redirect("/cart");
    contents = (
      <>
        <p className="mb-6">
          Already have an account?{" "}
          <Link
            href="/login?next=%2Fcart"
            className="text-violet-700 underline"
          >
            Sign in
          </Link>
        </p>
        <section className="mb-6 divide-y rounded-2xl bg-slate-50 px-5">
          {items.map((item) => (
            <div key={item.id} className="py-4">
              <div className="flex justify-between gap-2 font-semibold">
                {item.name} × {item.quantity}
                <span>₹{item.price.toFixed(2)}</span>
              </div>
              <p className="text-sm text-slate-600">
                {item.color} · {item.layerHeight} mm · {item.infill}% infill ·{" "}
                {item.supports ? "Supports" : "No supports"}
              </p>
            </div>
          ))}
        </section>
        {studioPaymentsAvailable() ? (
          <Payment ids={items.map((item) => item.id)} />
        ) : (
          <p>
            Payments are unavailable. Your plates are saved in your guest cart.
          </p>
        )}
      </>
    );
  }
  return (
    <div className="print-journey min-h-screen">
      <main className="guest-delivery mx-auto max-w-2xl px-5 py-12 text-slate-900">
        <StudioBack project={project} className="text-violet-700" />
        <div className="journey-title my-6">
          <span>Print studio · Checkout</span>
          <h1>{purchase ? "Your payment" : "Continue as guest"}</h1>
        </div>
        {process.env.FLUX_STUDIO_TEST_CHECKOUT === "1" &&
          process.env.RAZORPAY_ENVIRONMENT === "test" && (
            <p className="mb-5 rounded-xl bg-amber-50 p-4 font-medium text-amber-950">
              Razorpay Test Mode · No real charge. Test orders will not be
              printed or shipped.
            </p>
          )}
        {contents}
      </main>
    </div>
  );
}
