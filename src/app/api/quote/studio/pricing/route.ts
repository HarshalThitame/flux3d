import { recordStudio } from "@/lib/quote/studio-activity";
import { guestCheckoutEnabled } from "@/lib/quote/guest-controls";
import {
  type Manifest,
  manifestDigest,
  convertedPath,
  originalPath,
  sourceManifest,
  verifyOriginal,
} from "@/lib/quote/studio-sources";
import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import {
  createAdminSupabaseClient,
  isCurrentUserAdmin,
} from "@/lib/admin/server";
import { studioOwner, guestOwner } from "@/lib/quote/studio-access";
import { relay } from "@/lib/quote/studio-relay.mjs";
import { studioSettings } from "@/lib/quote/studio-settings";
import {
  bulk,
  settle,
  pricePlate,
  printers,
  finishes,
} from "@/lib/quote/studio-pricing";
import { rateLimitCheck } from "@/lib/rate-limit";
import { getPublicQuoteMaterials } from "@/lib/public-materials";

export const maxDuration = 120;
const schema = z
  .object({
    receipts: z
      .array(z.string().max(128))
      .min(1)
      .max(25)
      .refine((a) => new Set(a).size === a.length),
    quantity: z.number().int().min(1).max(100),
    finish: z.enum(finishes),
    color: z.string().min(1).max(100),
    originals: z.array(sourceManifest).max(25).optional(),
    prepareUploads: z.boolean().optional(),
    commit: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict();
const unavailable = (error: string, status = 409) =>
  Response.json({ error }, { status });
export async function POST(req: Request) {
  const url = new URL(req.url);
  const origin = req.headers.get("origin");
  const local =
    process.env.NODE_ENV === "development" &&
    url.hostname === "localhost" &&
    origin === "http://127.0.0.1:" + url.port;
  if (
    (origin !== url.origin && !local) ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return new Response(null, { status: 403 });
  const owner = (await studioOwner()) ?? (await guestOwner());
  if (
    !owner ||
    !(process.env.FLUX_STUDIO_PRICING === "1" || (await isCurrentUserAdmin()))
  )
    return new Response(null, { status: 403 });
  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success)
    return unavailable("Check your plate selection, quantity and finish.", 400);
  const {
    receipts,
    quantity,
    finish,
    color,
    commit,
    originals,
    prepareUploads,
  } = body.data;
  const guest = owner.startsWith("guest:");
  const storageOwner = guest ? owner.slice(6) : owner;
  if (
    guest &&
    process.env.FLUX_STUDIO_GUEST_CART !== "1" &&
    (commit || prepareUploads)
  )
    return unavailable("Guest checkout is unavailable.", 403);
  if (prepareUploads && !commit)
    return unavailable("Review pricing before uploading.", 400);
  if (commit && (!originals || originals.length !== receipts.length))
    return unavailable(
      "Include every original model when adding to cart.",
      400,
    );
  if (!(await rateLimitCheck("studio-price:" + owner, 60, 30)).success)
    return unavailable("Please retry in a minute.", 429);
  const admin = createAdminSupabaseClient();
  try {
    const secret = process.env.FLUX_STUDIO_KEY!;
    const jobs = relay(admin.storage, secret);
    const ids: string[] = [];
    for (const receipt of receipts) {
      const id = jobs.verify(receipt, owner);
      if (!id) return unavailable("Slice expired. Slice the plate again.");
      ids.push(id);
    }
    // Overlap catalog and receipt reads without retaining all 25 plate previews.
    const readBatch = (start: number) =>
      Promise.all(ids.slice(start, start + 3).map((id) => jobs.result(id)));
    const [{ settings: s }, materials, firstBatch] = await Promise.all([
      studioSettings(),
      getPublicQuoteMaterials(true),
      readBatch(0),
    ]);
    const lines = [];
    let batch = firstBatch;
    for (const [index, id] of ids.entries()) {
      if (index && index % 3 === 0) batch = await readBatch(index);
      const answer = batch[index % 3];
      if (answer.state !== "ready" || !answer.production)
        return unavailable(
          "A verified production slice is required. Please slice again.",
        );
      const { digest, settings: params } = answer.production;
      const files: Manifest | undefined = originals?.[lines.length];
      if (commit && (!files || manifestDigest(files) !== params.sourceDigest))
        return unavailable("The source files changed. Slice the plates again.");
      const r = { ...answer.result, paths: undefined };
      const m = materials.find(
        (m) => m.id === params.materialId && m.name === r.material,
      );
      if (
        !m ||
        m.pricePerGram !== Number(params.quotedRate) ||
        !m.colors.some((c) => c.name === color)
      )
        return unavailable(
          "Refresh materials and check the selected colour and rate.",
        );
      const input = {
        materialId: m.id,
        rate: m.pricePerGram,
        machine: m.machineRate,
        difficulty: m.difficultyFactor,
        quantity,
        finish,
        printer: printers.find((p) => p === r.printer)!,
        grams: Number(r.grams),
        seconds: Number(r.seconds),
      };
      const price = pricePlate(input, s);
      lines.push({ id, digest, params, r, m, input, price, files });
    }
    const totals = lines.map((l) => l.price.priceBeforeTaxPaise);
    const subtotal = totals.reduce((a, b) => a + b, 0);
    const tier = bulk(subtotal, s);
    const money = settle(subtotal - tier.discount, s);
    const key = createHmac("sha256", secret)
      .update(
        JSON.stringify([
          "studio-cart",
          owner,
          receipts,
          quantity,
          finish,
          color,
          s,
          totals,
        ]),
      )
      .digest("hex");
    const finishing = lines.reduce(
      (a, l) => a + l.price.postProcessingPaise,
      0,
    );
    if (!commit)
      recordStudio(req, owner, "Quoted", {
        quantity,
        finish,
        color,
        subtotal,
        discount: tier.discount,
        ...money,
        plates: lines.map(({ id, m, input, price, params, r }) => ({
          job: id,
          material: m.name,
          grams: input.grams,
          seconds: input.seconds,
          printer: input.printer,
          price,
          infill: params.infill,
          layer: r.layer,
          supports: params.support,
          dimensions: r.dimensions,
        })),
      });
    if (!commit)
      return Response.json(
        {
          key,
          totals,
          subtotal,
          finishing,
          ...tier,
          ...money,
          guest,
          guestCheckout: guest && (await guestCheckoutEnabled()),
          cartAvailable: !guest || process.env.FLUX_STUDIO_GUEST_CART === "1",
          hours: s.studio_options.validityHours,
        },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    if (key !== commit)
      return unavailable("Pricing changed. Review your updated total.");
    const expires = new Date(
      Date.now() + s.studio_options.validityHours * 3600000,
    ).toISOString();
    const plates: {
      version: Record<string, unknown>;
      item: Record<string, unknown>;
    }[] = [];
    const uploads: string[][] = [];
    const bucket = admin.storage.from("quote-models");
    for (const { id, digest, params, r, m, input, price, files } of lines) {
      if (!files) throw Error("Missing source files");
      const hash = createHash("sha256")
        .update(key + id)
        .digest("hex");
      const versionId = [
        hash.slice(0, 8),
        hash.slice(8, 12),
        "4" + hash.slice(13, 16),
        "8" + hash.slice(17, 20),
        hash.slice(20, 32),
      ].join("-");
      const path = storageOwner + "/studio-locked/" + versionId + ".stl";
      const urls: string[] = [];
      const converted: string[] = [];
      let finalCheck: Promise<void> | undefined;
      for (const [index, file] of files.entries()) {
        if (file.conversion || !/\.stl$/i.test(file.name)) {
          const conversion =
            file.conversion && jobs.verify(file.conversion, owner);
          if (
            !conversion ||
            (await jobs.result(conversion)).preview?.digest !== file.digest
          )
            return unavailable(
              "Open the original model again to verify its geometry.",
            );
        }
        const source = originalPath(storageOwner, versionId, index);
        if (prepareUploads) {
          const { data, error } = await bucket.createSignedUploadUrl(source, {
            upsert: false,
          });
          if (error || !data) throw Error("Upload unavailable");
          urls.push(data.signedUrl);
        } else {
          // Overlap the last STL check with the plate download. Both must
          // succeed before we persist the plate or create any cart rows.
          if (
            !file.conversion &&
            index === files.length - 1 &&
            file.size <= 8 * 1024 * 1024
          ) {
            finalCheck = verifyOriginal(bucket, source, file);
            continue;
          }
          await verifyOriginal(bucket, source, file);
          if (file.conversion) {
            const conversion = jobs.verify(file.conversion, owner);
            if (!conversion) throw Error("Invalid conversion receipt");
            const model = await jobs.convertedModel(conversion, file.digest);
            const target = convertedPath(storageOwner, versionId, index);
            const hash = createHash("sha256").update(model).digest("hex");
            const saved = await bucket.upload(target, model, {
              contentType: "application/octet-stream",
              upsert: false,
            });
            if (saved.error) {
              const existing = await bucket.download(target);
              if (
                !existing.data ||
                createHash("sha256")
                  .update(Buffer.from(await existing.data.arrayBuffer()))
                  .digest("hex") !== hash
              )
                throw Error("Converted file retention failed");
            }
            converted[index] = hash;
          }
        }
      }
      if (prepareUploads) {
        uploads.push(urls);
        continue;
      }
      const [bytes] = await Promise.all([
        jobs.production(id, digest),
        finalCheck,
      ]);
      const { error } = await bucket.upload(path, bytes, {
        contentType: "application/octet-stream",
        upsert: false,
      });
      if (error) {
        const { data } = await bucket.download(path);
        if (
          !data ||
          createHash("sha256")
            .update(Buffer.from(await data.arrayBuffer()))
            .digest("hex") !== digest
        )
          throw Error("File retention failed");
      }
      const name: string =
        m.name + " · " + input.printer + " · Plate " + (plates.length + 1);
      const [x, y, z] = r.dimensions;
      const dimensions = { x, y, z };
      const config = {
        materialId: m.id,
        materialName: m.name,
        color,
        quantity,
        infill: Number(params.infill),
        layerHeight: Number(r.layer),
        supports: params.support === "off" ? "never" : params.support,
        postProcessingLevel: finish,
        printer: r.printer,
        process: params,
      };
      const weight = input.grams * quantity;
      const total = price.priceBeforeTaxPaise / 100;
      const version = {
        id: versionId,
        quote_id: versionId,
        material_id: m.id,
        config,
        expires_at: expires,
        model_metadata: {
          originals: files.map(({ name, size, digest }, index) => ({
            ...(converted[index] ? { convertedDigest: converted[index] } : {}),
            name,
            size,
            digest,
          })),
          storagePath: path,
          fileName: name + ".stl",
          dimensionsMm: dimensions,
          digest,
        },
        pricing_snapshot: { ...price, input, settings: s },
        subtotal_paise: price.priceBeforeTaxPaise,
        authoritative_metrics: {
          finishedPartWeightGrams: (r.split?.model ?? input.grams) * quantity,
          billableMaterialGrams: weight,
          elapsedSeconds: input.seconds * quantity,
          plateCount: quantity,
        },
        profile_versions: {
          source: "studio-v2",
          slicer: r.version,
          printer: r.printer,
        },
      };
      const item = {
        id: versionId,
        addedAt: new Date(
          Date.parse(expires) -
            s.studio_options.validityHours * 3600000 +
            plates.length,
        ).toISOString(),
        quoteId: versionId,
        dedupeKey: versionId,
        quoteVersionId: versionId,
        studio: true,
        config: {
          materialId: m.id,
          color,
          quantity,
          infill: config.infill,
          layerHeight: config.layerHeight,
          postProcessingLevel: finish,
          supports: config.supports !== "never",
        },
        name,
        fileName: name + ".stl",
        fileUrl: path,
        price: total,
        totalPrice: total,
        quantity,
        material: m.name,
        color,
        weight,
        dimensions,
        estimatedTime: (input.seconds * quantity) / 3600,
        infill: config.infill,
        layerHeight: config.layerHeight,
        supports: config.supports !== "never",
        expiresAt: expires,
      };
      plates.push({ version, item });
    }
    if (prepareUploads)
      return Response.json(
        { uploads },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    const { error } = await admin.rpc(
      guest ? "save_guest_project" : "add_studio_project",
      {
        owner_id: storageOwner,
        plates,
      },
    );
    if (error) throw Error("Could not save project");
    recordStudio(
      req,
      owner,
      "Cart saved",
      {
        expires,
        versions: plates.map(({ version: v }) => ({
          id: v.id,
          model: v.model_metadata,
        })),
      },
      createHash("sha256").update(key).digest("hex"),
    );
    return Response.json({
      saved: true,
      guest,
      expires,
      ids: plates.map((p) => p.version.id),
    });
  } catch {
    return unavailable(
      "Could not verify pricing or save this project. Retry before checkout.",
      503,
    );
  }
}
