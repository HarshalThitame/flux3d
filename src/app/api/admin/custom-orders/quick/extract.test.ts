import { it, expect } from "vitest";
import { reviewOrder } from "./extract";
const item = {
  product: "Ferrari wall art",
  quantity: 2,
  price: 3500,
  details: "Red",
};
const raw = {
  recipient: "",
  name: "Rahul Patil",
  phone: "",
  address: "",
  items: [item],
  shipping: null,
  tax: null,
  discount: null,
  advance: null,
  notes: "",
  warnings: [],
};
it.each([
  "Shipping",
  "Shipping Charges",
  "Delivery fee",
  "Courier charges",
  "शिपिंग",
  "Shipping ₹150",
  "Shipping & handling".replace("&", "and"),
])("keeps %s out of products and counts it once", (product) => {
  const result = reviewOrder(
    {
      ...raw,
      shipping: 150,
      items: [item, { ...item, quantity: 1, price: 150, product }],
    },
    "Rahul Patil 2 Ferrari 3500 each shipping 150 total 7150",
    false,
  );
  expect(result.items).toEqual([item]);
  expect(result.shipping).toBe(150);
  expect(result.shippingNeedsReview).toBe(false);
});
it("separates address and validates Indian mobile", () => {
  const text = "Name: Rahul Patil, Flat 4, Pune 411045\nPhone: +91 98765 43210";
  expect(
    reviewOrder(
      {
        ...raw,
        name: "Rahul Patil, Flat 4, Pune 411045",
        phone: "+919876543210",
      },
      text,
      false,
    ),
  ).toMatchObject({
    name: "Rahul Patil",
    address: "Flat 4, Pune 411045",
    phone: "9876543210",
  });
});
it("leaves an ambiguous name and invented phone blank", () => {
  expect(
    reviewOrder(
      { ...raw, name: "Rahul Flat 14 Pune", phone: "9876543210" },
      "Rahul Flat 14 Pune",
      false,
    ),
  ).toMatchObject({ name: "", phone: "" });
});
it("does not mistake products or dates for delivery fees", () => {
  const items = [{ ...item, product: "Shipping container model" }];
  expect(
    reviewOrder(
      { ...raw, items },
      "Rahul Patil delivery 24 Dec, shipping 3 days",
      false,
    ),
  ).toMatchObject({ items, shipping: null });
});
it("requires review when fees conflict", () => {
  expect(
    reviewOrder({ ...raw, shipping: 200 }, "Rahul Patil shipping 150", false),
  ).toMatchObject({ shipping: null, shippingNeedsReview: true });
});
it("cross checks the total without subtracting advances", () => {
  expect(
    reviewOrder(
      { ...raw, advance: 2000 },
      "Rahul Patil total 7100",
      false,
    ).warnings.join(" "),
  ).toContain("7100");
});
