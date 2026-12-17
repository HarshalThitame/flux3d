// The loopback service only needs anonymous read access to the public catalog.
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
const local = new URL("../../../.env.local", import.meta.url);
function publicConfig() {
  const env =
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      ? process.env
      : parseEnv(readFileSync(local, "utf8"));
  return {
    origin: env.NEXT_PUBLIC_SUPABASE_URL,
    key: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}
export async function catalog() {
  const { origin, key } = publicConfig();
  const url = new URL("/rest/v1/materials", origin);
  url.search = new URLSearchParams({
    select: "id,name,summary,density,colors,price_per_gram,recommended_for",
    stock: "neq.Paused",
    price_per_gram: "gt.0",
    order: "price_per_gram.asc,name.asc",
  });
  const res = await fetch(url, {
    headers: { apikey: key },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw Error("Catalog unavailable");
  const rows = await res.json();
  return rows.map(
    ({
      id,
      name,
      summary,
      density,
      colors,
      price_per_gram,
      recommended_for,
    }) => ({
      id,
      name,
      summary,
      density,
      pricePerGram: Number(price_per_gram),
      recommendedFor: recommended_for,
      colors: (colors || [])
        .map((c) => ({ name: typeof c === "string" ? c : c?.name || c?.hex }))
        .filter((c) => c.name),
    }),
  );
}
