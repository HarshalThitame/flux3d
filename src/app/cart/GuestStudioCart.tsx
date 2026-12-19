import { guestCheckoutEnabled } from "@/lib/quote/guest-controls";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { getCurrentUserProfile } from "@/lib/auth/server";
import { guestCart, repeatPlate } from "@/lib/quote/studio-guest-cart";
import { bulk, settle } from "@/lib/quote/studio-pricing";
import { studioSettings } from "@/lib/quote/studio-settings";

async function changePlate(form: FormData) {
  "use server";
  if (await getCurrentUserProfile()) return;
  const cart = await guestCart();
  const row = cart?.rows.find((r) => r.id === form.get("id"));
  if (!cart || !row) return;
  const table = createAdminSupabaseClient().from("studio_guest_cart");
  const query =
    form.get("intent") === "remove"
      ? table.delete()
      : table.update({
          plate: repeatPlate(row.plate, Number(form.get("quantity"))),
        });
  const { error } = await query
    .eq("session_id", cart.session)
    .eq("id", row.id)
    .gt("expires_at", new Date().toISOString());
  if (error) throw Error("Unable to update this plate.");
  revalidatePath("/cart");
}

const money = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });

export default async function GuestStudioCart({
  cart,
}: {
  cart: Awaited<ReturnType<typeof guestCart>>;
}) {
  if (!cart) return null;
  const checkout = await guestCheckoutEnabled();
  const purchases = checkout
    ? (
        await createAdminSupabaseClient()
          .from("studio_guest_purchases")
          .select("id,paid_at,amount")
          .eq("session_id", cart.session)
          .is("revoked_at", null)
          .order("consent_at", { ascending: false })
      ).data
    : [];
  const history = (
    <section className="my-6 space-y-3">
      {purchases?.map((p) => (
        <Link
          key={p.id}
          className="block rounded-xl bg-violet-50 p-4 text-violet-800"
          href={"/cart/guest?purchase=" + p.id}
        >
          {p.paid_at ? "View confirmed order" : "Resume payment"} ·{" "}
          {money(p.amount)} →
        </Link>
      ))}
    </section>
  );
  if (!cart.rows.length)
    return (
      <main className="mx-auto max-w-3xl px-5 pt-32">
        <h1 className="text-2xl font-bold">Your guest orders</h1>
        {history}
        <Link href="/instant-quote">Get a new quote</Link>
      </main>
    );
  const { settings } = await studioSettings();
  const subtotal = cart.rows.reduce(
    (sum, r) => sum + r.plate.version.subtotal_paise,
    0,
  );
  const tier = bulk(subtotal, settings);
  const total = settle(subtotal - tier.discount, settings);
  return (
    <main className="mx-auto max-w-5xl px-5 pb-20 pt-32 text-[#070b1d]">
      <p className="text-sm font-semibold text-violet-700">
        Quote Studio · Guest cart
      </p>
      {history}
      <Link
        className="float-right text-sm text-violet-700 underline"
        href="/login?next=%2Fcart"
      >
        Already have an account? Sign in
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Your print project</h1>
      <p className="mt-2 text-sm text-slate-600">
        Saved in this browser until{" "}
        {new Date(
          Math.min(...cart.rows.map((r) => Date.parse(r.expires_at))),
        ).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}{" "}
        IST.
      </p>
      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <section className="space-y-4">
          {cart.rows.map(({ id, plate: { item, version } }) => (
            <article
              key={id}
              className="rounded-3xl border border-violet-100 p-5"
            >
              <div className="flex justify-between gap-2 font-semibold">
                <h2>{item.name}</h2>
                <span>{money(version.subtotal_paise)}</span>
              </div>
              <p className="mt-2 break-words text-sm text-slate-600">
                {version.model_metadata.originals.map((f) => f.name).join(", ")}
              </p>
              <p className="my-3 text-sm">
                {item.color} · {item.layerHeight} mm · {item.infill}% infill ·{" "}
                {item.weight?.toFixed(2)} g
              </p>
              <form
                action={changePlate}
                className="flex flex-wrap items-center gap-3 text-sm"
              >
                <input type="hidden" name="id" value={id} />
                <label>
                  Quantity{" "}
                  <input
                    className="ml-1 w-20 rounded-xl border p-3"
                    type="number"
                    name="quantity"
                    min={1}
                    max={100}
                    required
                    defaultValue={item.quantity}
                  />
                </label>
                <button className="rounded-xl bg-violet-50 px-4 py-3 font-semibold text-violet-800">
                  Update
                </button>
                <button
                  formNoValidate
                  name="intent"
                  value="remove"
                  className="ml-auto py-3 text-slate-600"
                >
                  Remove
                </button>
              </form>
            </article>
          ))}
          <Link
            href="/instant-quote"
            className="inline-block py-3 font-semibold text-violet-700"
          >
            + Add another model
          </Link>
          <Link href="/cart?classic=1" className="ml-4 text-sm underline">
            Classic cart
          </Link>
        </section>
        <aside className="space-y-4 rounded-3xl bg-violet-50 p-6">
          <h2 className="text-lg font-semibold">Order summary</h2>
          {[
            ["Printing", subtotal],
            ["Bulk savings", -tier.discount],
            ["Minimum adjustment", total.minimum],
            [total.inclusive ? "GST included" : "GST", total.tax],
            ["Estimated delivery", total.delivery],
          ].map(([label, value]) =>
            value !== 0 || label === "Estimated delivery" ? (
              <div key={label} className="flex justify-between text-sm">
                <span>{label}</span>
                <span>{value === 0 ? "Free" : money(Number(value))}</span>
              </div>
            ) : null,
          )}
          <div className="flex justify-between border-t border-violet-200 pt-4 text-lg font-bold">
            <span>Total</span>
            {money(total.total)}
          </div>
          {checkout ? (
            <Link
              href="/cart/guest"
              className="block rounded-xl bg-violet-700 p-4 text-center font-semibold text-white"
            >
              Continue as guest
            </Link>
          ) : (
            <p>Guest payment is unavailable in this preview.</p>
          )}
        </aside>
      </div>
    </main>
  );
}
