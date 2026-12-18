import { getPublicQuoteMaterials } from "@/lib/public-materials";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { relay, plateLimit } from "@/lib/quote/studio-relay.mjs";

import { studioOwner, studioEnabled } from "@/lib/quote/studio-access";
import { rateLimitCheck, rateLimitResponse } from "@/lib/rate-limit";

const unavailable = () => new Response(null, { status: 503 });
const limited = () =>
  new Response(null, { status: 429, headers: { "Retry-After": "60" } });
function client() {
  return relay(
    createAdminSupabaseClient().storage,
    process.env.FLUX_STUDIO_KEY,
  );
}
async function submit(req: Request) {
  const url = new URL(req.url);
  // Next normalizes the loopback address to localhost in development.
  const origin = req.headers.get("origin");
  const loopback =
    process.env.NODE_ENV === "development" &&
    url.hostname === "localhost" &&
    origin === "http://127.0.0.1:" + url.port;
  if (
    (origin !== url.origin && !loopback) ||
    req.headers.get("content-type") !== "application/octet-stream"
  )
    return new Response(null, { status: 403 });
  const owner = await studioOwner();
  if (!owner) return new Response(null, { status: 401 });
  if (
    !(await rateLimitCheck("studio:" + owner, 3600, 30)).success ||
    !(
      await rateLimitResponse(req, {
        prefix: "studio-post",
        windowSeconds: 60,
        maxRequests: 10,
      })
    ).success
  )
    return limited();
  const jobs = client();
  const length = Number(req.headers.get("content-length"));
  const stage = req.headers.get("x-studio-stage");
  const size = Number(req.headers.get("x-studio-size"));
  if (
    url.search.length > 1900 ||
    (stage
      ? !["start", "finish"].includes(stage) ||
        length !== 0 ||
        !Number.isSafeInteger(size) ||
        size < 134 ||
        size > plateLimit ||
        (size - 84) % 50 !== 0
      : !(length >= 134 && length <= 4194304))
  )
    return new Response(null, { status: 413 });
  const params = Object.fromEntries(url.searchParams);
  const selected = (await getPublicQuoteMaterials()).find(
    (m) => m.id === params.materialId && m.name === params.material,
  );
  if (!selected || selected.pricePerGram !== Number(params.quotedRate))
    return new Response(null, { status: 409 });
  if ((await jobs.list("in")).length >= 24) return limited();
  if (stage === "start") {
    const pending = await jobs.list("uploads");
    if (
      pending.reduce(
        (sum: number, f: { metadata?: { size?: number } }) =>
          sum + Number(f.metadata?.size || 0),
        0,
      ) +
        size >
      500 * 1024 ** 2
    )
      return limited();
    return Response.json(await jobs.startUpload(owner, size, params), {
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (stage === "finish") {
    const id = await jobs.finishUpload(
      owner,
      size,
      params,
      req.headers.get("x-studio-ticket") || "",
      req.headers.get("x-studio-iv") || "",
      req.headers.get("x-studio-tag") || "",
    );
    return id
      ? Response.json({ id }, { status: 202 })
      : new Response(null, { status: 422 });
  }
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length !== length || bytes.readUInt32LE(80) * 50 + 84 !== length)
    return new Response(null, { status: 422 });
  const id = jobs.receipt(await jobs.enqueue(params, bytes), owner);
  return Response.json({ id }, { status: 202 });
}

export async function POST(req: Request) {
  try {
    return await submit(req);
  } catch {
    return unavailable();
  }
}
export async function GET(req: Request) {
  try {
    const token = new URL(req.url).searchParams.get("id");
    if (
      !(
        await rateLimitResponse(req, {
          prefix: "studio-poll",
          windowSeconds: 60,
          maxRequests: 120,
        })
      ).success
    )
      return limited();
    const owner = await studioOwner();
    if (!owner && (token || !studioEnabled()))
      return new Response(null, { status: 401 });
    const jobs = client();
    const headers = { "Cache-Control": "private, no-store" };
    if (!token)
      return Response.json(
        { ...(await jobs.status()), signedIn: !!owner },
        { headers },
      );
    const id = jobs.verify(token, owner);
    if (!id) return new Response(null, { status: 404 });
    const answer = await jobs.result(id);
    if (answer.state !== "queued") return Response.json(answer, { headers });
    const { online, slicing } = await jobs.status(id);
    return Response.json(
      { online, state: slicing ? "slicing" : "queued" },
      { headers },
    );
  } catch {
    return unavailable();
  }
}
