import { journeyHeaders } from "./activity.js";
const decode = (hex) =>
  Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));

export async function convertedModel(file, send, statusUrl, progress, active) {
  const bytes = await file.arrayBuffer();
  if (!active()) throw Error("Cancelled");
  const response = await send(bytes);
  if (response.status === 429)
    throw Error(
      "The queue is busy or your upload limit was reached. Please retry later.",
    );
  if (!response.ok)
    throw Error(
      "The model upload failed. Check your connection and try again.",
    );
  const { id } = await response.json();
  for (let i = 0; i < 180 && active(); i++) {
    progress("Converting geometry…");
    await new Promise((resolve) => setTimeout(resolve, 2500));
    if (!active()) break;
    const poll = await fetch(statusUrl(id), {
      headers: journeyHeaders,
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!poll || poll.status >= 500 || poll.status === 429) continue;
    if (!poll.ok)
      throw Error("Your private upload expired. Open the model again.");
    const { state, preview } = await poll.json();
    if (state === "queued" || state === "slicing") continue;
    if (state !== "ready" || !preview)
      throw Error(
        "Unsupported or damaged geometry. Try a simpler export. For 3MF, export a single geometry document without project settings.",
      );
    progress("Loading preview…");
    const model = await fetch(preview.url, {
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(120000),
    });
    if (!model.ok || preview.size > 50 * 1024 ** 2)
      throw Error("Preview unavailable. Please retry.");
    const encrypted = new Uint8Array(preview.size + 16);
    const data = await model.arrayBuffer();
    if (data.byteLength !== preview.size)
      throw Error("Preview download interrupted.");
    encrypted.set(new Uint8Array(data));
    encrypted.set(decode(preview.tag), preview.size);
    const key = await crypto.subtle.importKey(
      "raw",
      decode(preview.key),
      "AES-GCM",
      false,
      ["decrypt"],
    );
    const stl = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(preview.iv) },
      key,
      encrypted,
    );
    if (
      stl.byteLength < 134 ||
      new DataView(stl).getUint32(80, true) * 50 + 84 !== stl.byteLength
    )
      throw Error("Invalid preview geometry.");
    return { stl, receipt: id };
  }
  throw Error(
    "Conversion took too long. Check the slicer connection and retry.",
  );
}
