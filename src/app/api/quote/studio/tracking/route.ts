import { trackedPurchase } from "@/lib/quote/guest-payment";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { rateLimitResponse } from "@/lib/rate-limit";

export async function POST(req: Request) {
  if (
    !(
      await rateLimitResponse(req, {
        prefix: "studio-track",
        windowSeconds: 60,
        maxRequests: 30,
      })
    ).success
  )
    return new Response(null, { status: 429 });
  const [id, token] = (req.headers.get("x-studio-order") || "").split(".");
  const purchase = await trackedPurchase(id, token);
  if (!purchase) return new Response(null, { status: 404 });
  const { data, error } = await createAdminSupabaseClient()
    .from("orders")
    .select(
      "id,order_number,material,color,quantity,status,tracking_number,courier_name,serial_number",
    )
    .eq("studio_purchase_id", id)
    .is("user_id", null)
    .eq("payment_status", "paid")
    .order("serial_number");
  if (error || !data?.length) return new Response(null, { status: 404 });
  return Response.json(
    {
      amount: purchase.amount,
      orders: data.map(
        ({
          id,
          order_number,
          material,
          color,
          quantity,
          status,
          tracking_number,
          courier_name,
        }) => ({
          id,
          order_number,
          material,
          color,
          quantity,
          status,
          tracking_number,
          courier_name,
        }),
      ),
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
