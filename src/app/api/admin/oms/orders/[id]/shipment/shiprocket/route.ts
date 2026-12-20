import { requireAdminRequest } from "@/lib/admin/request";
import {
  lookupTracking,
  normalizeAwb,
  syncCustomAwb,
} from "@/lib/shiprocket/oms-tracking";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminRequest();
  if (!auth.user) return auth.response ?? new Response(null, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const awb = normalizeAwb(body?.awb);
  if (!awb || !["preview", "link", "refresh"].includes(body?.action))
    return Response.json(
      { error: "Enter a valid Shiprocket AWB." },
      { status: 400 },
    );
  try {
    if (body.action === "preview")
      return Response.json({ tracking: await lookupTracking(awb) });
    // Only a deliberate link may create a shipment. The RPC requires an existing link without an actor.
    if (body.action === "refresh")
      return Response.json(await syncCustomAwb(awb, id));
    return Response.json(await syncCustomAwb(awb, id, auth.user.id));
  } catch (e) {
    const problem = e as { code?: string; message?: string };
    if (problem.code === "23505" || problem.message === "Another AWB linked")
      return Response.json(
        { error: "AWB or order already linked. Check the existing shipment." },
        { status: 409 },
      );
    if (problem.message === "Closed order")
      return Response.json({ error: "This order is closed." }, { status: 409 });
    return Response.json(
      { error: "Could not verify the AWB. Check the number and retry." },
      { status: 502 },
    );
  }
}
