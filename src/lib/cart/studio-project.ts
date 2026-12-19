import type { CartItem } from "./types";

// An invalid or incomplete Buy Now link must never fall back to the full cart.
export function projectItems(cart: CartItem[], selection?: string) {
  if (selection === undefined) return cart;
  const ids = projectIds(selection);
  if (!ids.length) return [];
  const found = ids.map((id) =>
    cart.find((item) => item.studio && item.quoteVersionId === id),
  );
  return found.every((item): item is CartItem => !!item) ? found : [];
}

export function projectIds(selection: string): string[] {
  const ids = selection.split(",");
  if (
    ids.length > 25 ||
    new Set(ids).size !== ids.length ||
    ids.some(
      (id) =>
        !/^([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-8[a-f0-9]{3}-[a-f0-9]{12})$/.test(
          id,
        ),
    )
  )
    return [];
  return ids;
}
