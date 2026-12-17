import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import Receipt from "./page";

const { maybeSingle, eq } = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
  eq: vi.fn().mockReturnThis(),
}));

vi.mock("@/lib/admin/server", () => ({
  createAdminSupabaseClient: () => ({
    from: () => ({ select: () => ({ eq, maybeSingle }) }),
  }),
}));
vi.mock("@/lib/auth/server", () => ({
  getCurrentUserProfile: async () => ({ profile: { id: "owner" } }),
}));
vi.mock("@/components/shop/ShopShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("next/navigation", () => ({
  redirect(destination: string) {
    throw new Error(destination);
  },
}));

function loadReceipt(payment_status: string) {
  maybeSingle.mockResolvedValueOnce({
    data: {
      id: "order-1",
      order_number: "TEST-123",
      payment_status,
      placed_at: "2026-12-01T12:00:00Z",
      total_amount: 699,
      items: [],
      shipping_address: {
        city: "Pune",
        state: "Maharashtra",
        pincode: "411001",
      },
    },
  });
  return Receipt({ searchParams: Promise.resolve({ orderId: "order-1" }) });
}

it("shows the owner's paid receipt without asking for a second payment", async () => {
  const html = renderToStaticMarkup(await loadReceipt("captured"));
  expect(eq).toHaveBeenCalledWith("user_id", "owner");
  expect(html).toContain("Payment received");
  expect(html).toContain("Amount paid");
  expect(html).toContain("TEST-123");
  expect(html).not.toContain("on delivery");
});

it.each(["pending", "failed"])(
  "returns %s payments to the order",
  async (status) => {
    await expect(loadReceipt(status)).rejects.toThrow("/3d-shop/order/order-1");
  },
);
