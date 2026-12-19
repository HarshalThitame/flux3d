import { expect, it } from "vitest";
import type { CartItem } from "@/lib/cart/types";
import { projectItems } from "@/lib/cart/studio-project";

const [a, b, c] = [1, 2, 3].map(
  (n) => "abcdef00-0000-4000-8000-00000000000" + n,
);
const cart = [a, b, c].map((quoteVersionId) => ({
  quoteVersionId,
  studio: quoteVersionId !== c,
})) as CartItem[];
it("keeps Buy Now isolated and preserves ordinary checkout", () => {
  expect(projectItems(cart)).toBe(cart);
  expect(projectItems(cart, b)).toEqual([cart[1]]);
  expect(projectItems(cart, b + "," + a)).toEqual([cart[1], cart[0]]);
});
it.each(["", "unknown", a + "," + a, c, a + "," + b.replace("00-", "01-")])(
  "never falls back to full cart for %s",
  (selection) => {
    expect(projectItems(cart, selection)).toEqual([]);
  },
);
