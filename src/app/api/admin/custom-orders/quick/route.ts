import { instructions, reviewOrder, parseShopQuote } from "./extract";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import { requireAdminRequest } from "@/lib/admin/request";

const amount = z.number().nullable();
const schema = z.object({
  name: z.string(),
  recipient: z.string(),
  phone: z.string(),
  address: z.string(),
  items: z.array(
    z.object({
      product: z.string(),
      details: z.string(),
      quantity: amount,
      price: amount,
    }),
  ),
  shipping: amount,
  discount: amount,
  tax: amount,
  advance: amount,
  notes: z.string(),
  warnings: z.array(z.string()),
});
export type OrderPreview = z.infer<typeof schema> & {
  shippingNeedsReview?: boolean;
  quotedSubtotal?: number;
  quotedTotal?: number;
};

const error = (error: string, status = 400) =>
  Response.json({ error }, { status });
const limit = 4_000_000;
export async function POST(request: Request): Promise<Response> {
  const auth = await requireAdminRequest();
  if (!auth.user) return auth.response ?? error("Unauthorized", 401);
  if (Number(request.headers.get("content-length")) > limit + 20000)
    return error("Keep attachments under 4 MB.", 413);
  const data = await request.formData().catch(() => null);
  if (!data) return error("Invalid order input.");
  const text = String(data.get("text") ?? "").trim();
  const files = data.getAll("media");
  const images: File[] = [];
  let audio: File | undefined;
  let size = 0;
  for (const file of files) {
    if (!(file instanceof File) || !file.size) return error("Invalid file.");
    size += file.size;
    if (/^image\/(jpeg|png|webp)$/.test(file.type)) images.push(file);
    else if (!audio && /^audio\/(webm|mp4|mpeg|wav|x-m4a)(;|$)/.test(file.type))
      audio = file;
    else
      return error(
        "Use JPG, PNG, WebP or one WebM, MP3, WAV or M4A recording.",
      );
  }
  if (
    size > limit ||
    images.length > 5 ||
    text.length > 12000 ||
    (!text && !files.length)
  )
    return error("Add text or media. Use up to 5 screenshots and 4 MB total.");
  const quote = files.length === 0 ? parseShopQuote(text) : null;
  if (quote) return Response.json({ draft: quote, transcript: "" });
  if (!process.env.OPENAI_API_KEY)
    return error(
      "OpenAI is not configured. Set OPENAI_API_KEY on the server or use manual entry.",
      503,
    );
  const ai = new OpenAI({ timeout: 50000, maxRetries: 0 });
  try {
    const transcript = audio
      ? (
          await ai.audio.transcriptions.create({
            file: audio,
            model: "gpt-4o-mini-transcribe",
          })
        ).text
      : "";
    const result = await ai.chat.completions.parse({
      model: "gpt-4.1",
      temperature: 0,
      store: false,
      response_format: zodResponseFormat(schema, "order_preview"),
      messages: [
        {
          role: "system",
          content: instructions,
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: [text, transcript].join("\n") || "Read screenshots",
            },
            ...(await Promise.all(
              images.map(async (file) => ({
                type: "image_url" as const,
                image_url: {
                  url:
                    "data:" +
                    file.type +
                    ";base64," +
                    Buffer.from(await file.arrayBuffer()).toString("base64"),
                },
              })),
            )),
          ],
        },
      ],
    });
    const draft = result.choices[0]?.message.parsed;
    if (!draft)
      return error("Could not identify an order. Add details and retry.", 422);
    return Response.json({
      draft: reviewOrder(
        draft,
        [text, transcript].join("\n"),
        images.length > 0,
      ),
      transcript,
    });
  } catch {
    return error(
      "Could not read the order. Check your inputs and OpenAI access, or use manual entry.",
      502,
    );
  }
}
