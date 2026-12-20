import { recordStudio } from "@/lib/quote/studio-activity";
import { notifySlicer, streamStages } from "@/lib/quote/studio-events";
import { randomUUID } from "node:crypto";
import { guestControls } from "@/lib/quote/guest-controls";
import { getPublicQuoteMaterials } from "@/lib/public-materials";
import {
  createAdminSupabaseClient,
  isCurrentUserAdmin,
} from "@/lib/admin/server";
import { relay, plateLimit } from "@/lib/quote/studio-relay.mjs";

import {
  studioOwner,
  studioEnabled,
  guestSlicing,
  guestOwner,
  studioSlot,
  queuedStudioJobs,
} from "@/lib/quote/studio-access";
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
  if (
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
  const converting = url.searchParams.has("convert");
  if (
    converting &&
    (process.env.FLUX_STUDIO_FORMATS !== "1" ||
      !stage ||
      url.search !== "?convert=geometry")
  )
    return new Response(null, { status: 403 });
  const size = Number(req.headers.get("x-studio-size"));
  if (
    url.search.length > 1900 ||
    (stage
      ? !["start", "finish"].includes(stage) ||
        length !== 0 ||
        !Number.isSafeInteger(size) ||
        size < 1 ||
        size > plateLimit ||
        (!converting && (size < 134 || (size - 84) % 50 !== 0))
      : !(length >= 134 && length <= 4194304))
  )
    return new Response(null, { status: 413 });
  const account = await studioOwner();
  const controls = guestSlicing() || converting ? await guestControls() : null;
  if (!account && (!controls?.slicing || size > controls.file_mb * 1024 ** 2))
    return new Response(null, { status: controls?.slicing ? 413 : 403 });
  if (converting && !controls?.formats.length)
    return new Response(null, { status: 403 });
  const owner =
    account ??
    (stage
      ? await guestOwner(stage === "start", controls?.session_hours)
      : null);
  if (!owner) return new Response(null, { status: 401 });
  if (
    account &&
    stage !== "finish" &&
    !(
      await rateLimitCheck(
        (converting ? "studio-convert:" : "studio:") + owner,
        3600,
        controls?.account_hourly ?? 30,
      )
    ).success
  )
    return limited();
  const params = Object.fromEntries(url.searchParams);
  if (converting && controls)
    params.allowedFormats = controls.formats.join(",");
  if (
    params.pricing === "v2" &&
    process.env.FLUX_STUDIO_PRICING !== "1" &&
    !(await isCurrentUserAdmin())
  )
    return new Response(null, { status: 403 });
  if (!converting) {
    const selected = (
      await getPublicQuoteMaterials(params.pricing === "v2")
    ).find((m) => m.id === params.materialId && m.name === params.material);
    if (!selected || selected.pricePerGram !== Number(params.quotedRate))
      return new Response(null, { status: 409 });
  }
  const pendingJobs = await jobs.list("in");
  if (pendingJobs.length >= 24) return limited();
  if (stage !== "finish") {
    // Reclaim completed jobs even when a previous tab missed its final poll.
    const active = await queuedStudioJobs(owner);
    for (const row of active) {
      const id: string = row.job_id;
      if (pendingJobs.some((f: { name: string }) => f.name === id)) continue;
      // A publisher can fail between reserving a slot and writing its input.
      // Allow five minutes before reclaiming a missing input with no output.
      if (
        Date.now() - Date.parse(row.submitted_at) > 300000 ||
        (await jobs.result(id)).state !== "queued"
      )
        await studioSlot(row.owner_key, "release", id);
    }
  }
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
    const upload = await jobs.startUpload(owner, size, params);
    if (
      !(await studioSlot(
        owner,
        converting ? "convert" : "reserve",
        upload.ticket.split(".")[0],
      ))
    )
      return limited();
    return Response.json(upload, {
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (stage === "finish") {
    const ticket = req.headers.get("x-studio-ticket") || "";
    const job = ticket.split(".")[0];
    if (!jobs.verifyUpload(ticket, owner, size, params))
      return new Response(null, { status: 422 });
    if (!(await studioSlot(owner, "submit", job))) return limited();
    const id = await jobs.finishUpload(
      owner,
      size,
      params,
      ticket,
      req.headers.get("x-studio-iv") || "",
      req.headers.get("x-studio-tag") || "",
    );
    if (!id) await studioSlot(owner, "release", job);
    else notifySlicer(jobs.topic);
    recordStudio(
      req,
      owner,
      id
        ? converting
          ? "Conversion queued"
          : "Slice queued"
        : "Upload failed",
      { job, size },
      job,
    );
    return id
      ? Response.json({ id }, { status: 202 })
      : new Response(null, { status: 422 });
  }
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length !== length || bytes.readUInt32LE(80) * 50 + 84 !== length)
    return new Response(null, { status: 422 });
  const job = randomUUID();
  if (!(await studioSlot(owner, "direct", job))) return limited();
  const id = jobs.receipt(await jobs.enqueue(params, bytes, job), owner);
  notifySlicer(jobs.topic);
  recordStudio(req, owner, "Slice queued", { job, size: length }, job);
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
    const owner = (await studioOwner()) ?? (token ? await guestOwner() : null);
    if (!owner && (token || !studioEnabled()))
      return new Response(null, { status: 401 });
    const jobs = client();
    const headers = { "Cache-Control": "private, no-store" };
    const controls =
      !token && (guestSlicing() || process.env.FLUX_STUDIO_FORMATS === "1")
        ? await guestControls()
        : null;
    if (!token)
      return Response.json(
        {
          ...(await jobs.status()),
          signedIn: !!owner,
          draftOwner: owner ?? "guest",
          formats:
            process.env.FLUX_STUDIO_FORMATS === "1" &&
            !!controls?.formats.length &&
            (!!owner || (guestSlicing() && controls.slicing)),
          supported: controls?.formats,
          fileMiB: owner ? 50 : controls?.file_mb,
          guestSlicing: !owner && guestSlicing() && !!controls?.slicing,
        },
        { headers },
      );
    const id = jobs.verify(token, owner);
    if (!id) return new Response(null, { status: 404 });
    if (req.headers.get("accept")?.includes("text/event-stream"))
      return streamStages(req, jobs.topic, id);
    const answer = await jobs.result(id);
    if (answer.state !== "queued" && owner)
      await studioSlot(owner, "release", id);
    if (answer.state !== "queued" && owner)
      recordStudio(
        req,
        owner,
        answer.state === "ready" ? "Job ready" : "Job failed",
        { job: id },
        id,
      );
    if (answer.state !== "queued")
      return Response.json(
        {
          state: answer.state,
          result: answer.result,
          preview: answer.preview
            ? await jobs.preview(id, answer.preview)
            : undefined,
        },
        { headers },
      );
    const { online, slicing, stages, busy } = await jobs.status(id);
    let ahead = 0;
    if (online && !slicing) {
      const inputs = await jobs.list("in");
      const position = inputs.findIndex(
        (item: { name: string }) => item.name === id,
      );
      ahead = Math.max(0, position);
      // Recover a missed wake only while a real input is waiting.
      if (
        position === 0 &&
        Date.now() - Date.parse(inputs[0].created_at) > 5000
      )
        notifySlicer(jobs.topic);
    }
    return Response.json(
      { online, stages, busy, ahead, state: slicing ? "slicing" : "queued" },
      { headers },
    );
  } catch {
    return unavailable();
  }
}
