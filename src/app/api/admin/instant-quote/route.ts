import { z } from "zod";
import { isStudioOperator } from "@/lib/quote/studio-activity";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { originalPath } from "@/lib/quote/studio-sources";
import { relay } from "@/lib/quote/studio-relay.mjs";
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET(req: Request) {
  if (!(await isStudioOperator())) return json(null, 403);
  const db = createAdminSupabaseClient();
  const params = new URL(req.url).searchParams;
  if (params.has("worker")) {
    try {
      const worker = relay(db.storage, process.env.FLUX_STUDIO_KEY);
      const [pulse, queue] = await Promise.all([
        worker.status(),
        worker.list("in"),
      ]);
      return json({
        online: pulse.online,
        busy: !!pulse.busy,
        queue: queue.length,
      });
    } catch {
      return json(null, 503);
    }
  }
  const query = z
    .object({
      since: z.string().datetime(),
      until: z.string().datetime(),
      page: z.coerce.number().int().min(0).max(100000),
    })
    .safeParse(Object.fromEntries(params));
  if (!query.success) return json(null, 400);
  const { since, until, page } = query.data;
  const { data, error } = await db.rpc("iq_board", {
    since_at: since,
    until_at: until,
    page_no: page,
  });
  if (error)
    return json(
      {
        error:
          "Activity unavailable. Check the Studio activity migration and database connection.",
      },
      503,
    );
  return json(data);
}
const uuid = z.string().uuid();
const action = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("note"),
    journey: uuid,
    note: z.string().max(2000),
    remind_at: z.string().datetime().nullable(),
  }),
  z.object({
    kind: z.enum(["preview", "original"]),
    journey: uuid,
    event: z.number().int(),
    version: uuid,
    index: z.number().int().min(0).max(99),
  }),
]);
export async function POST(req: Request) {
  if (
    req.headers.get("origin") !== new URL(req.url).origin ||
    !(await isStudioOperator())
  )
    return json(null, 403);
  const body = action.safeParse(await req.json().catch(() => null));
  if (!body.success) return json(null, 400);
  const db = createAdminSupabaseClient();
  const input = body.data;
  if (input.kind === "note") {
    const { error } = await db.from("iq_notes").upsert({
      journey: input.journey,
      note: input.note,
      remind_at: input.remind_at,
      updated_at: new Date().toISOString(),
    });
    return json({ ok: !error }, error ? 503 : 200);
  }
  const { data } = await db
    .from("iq_events")
    .select("actor,detail")
    .eq("journey", input.journey)
    .eq("id", input.event)
    .eq("kind", "Cart saved")
    .single();
  const version = data?.detail.versions.find(
    (v: { id: string }) => v.id === input.version,
  );
  const owner = data?.actor?.replace(/^guest:/, "");
  const file = version?.model.originals[input.index];
  if (!file || !uuid.safeParse(owner).success) return json(null, 404);
  const preview = input.kind === "preview";
  const path = preview
    ? owner + "/studio-locked/" + input.version + ".stl"
    : originalPath(owner, input.version, input.index);
  const result = await db.storage
    .from("quote-models")
    .createSignedUrl(path, 60, preview ? {} : { download: file.name });
  if (!result.data) return json(null, 404);
  const { error } = await db.from("iq_events").insert({
    journey: input.journey,
    kind: "Owner " + input.kind,
    detail: { version: input.version, index: input.index },
  });
  if (error) return json(null, 503);
  return json({ url: result.data.signedUrl });
}
