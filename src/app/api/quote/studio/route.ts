import { getPublicQuoteMaterials } from "@/lib/public-materials";
import {
  isCurrentUserAdmin,
  createAdminSupabaseClient,
} from "@/lib/admin/server";
import { relay } from "@/lib/quote/studio-relay.mjs";

// Private pilot only. Public checkout uses the separate authoritative pricing pipeline.
async function client() {
  const key = process.env.FLUX_STUDIO_KEY;
  if (!key || !(await isCurrentUserAdmin())) return null;
  return relay(createAdminSupabaseClient().storage, key);
}
export async function POST(req: Request) {
  const url = new URL(req.url);
  if (
    req.headers.get("origin") !== url.origin ||
    req.headers.get("content-type") !== "application/octet-stream"
  )
    return new Response(null, { status: 403 });
  const jobs = await client();
  if (!jobs) return new Response(null, { status: 404 });
  const length = Number(req.headers.get("content-length"));
  if (!(length >= 134 && length <= 4194304) || url.search.length > 2048)
    return new Response(null, { status: 413 });
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length !== length || bytes.readUInt32LE(80) * 50 + 84 !== length)
    return new Response(null, { status: 422 });
  const params = Object.fromEntries(url.searchParams);
  const selected = (await getPublicQuoteMaterials()).find(
    (m) => m.id === params.materialId && m.name === params.material,
  );
  if (!selected || selected.pricePerGram !== Number(params.quotedRate))
    return new Response(null, { status: 409 });
  const id = await jobs.enqueue(params, bytes);
  return Response.json({ id }, { status: 202 });
}
export async function GET(req: Request) {
  const jobs = await client();
  const id = new URL(req.url).searchParams.get("id");
  if (!jobs || !id || !/^[a-f0-9-]{36}$/.test(id))
    return new Response(null, { status: 404 });
  return Response.json(await jobs.result(id), {
    headers: { "Cache-Control": "no-store" },
  });
}
