import {
  productionForOrders,
  guestProduction,
} from "@/lib/admin/studio-production";
import { notFound } from "next/navigation";
import { getAdminOrderById } from "@/lib/admin/queries";
import OrderDetailClient from "./OrderDetailClient";

export const dynamic = "force-dynamic";

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  const order = await getAdminOrderById(orderId);

  if (!order) {
    notFound();
  }

  const ids = order.items
    .filter((item) => item.fileUrl?.includes("/studio-locked/"))
    .map((item) => item.id);
  const guest = await guestProduction(ids);
  if (guest)
    return (
      <OrderDetailClient
        initialOrder={{ ...order, email: guest.email }}
        production={guest.production}
      />
    );
  const production = order.userId
    ? await productionForOrders(ids, order.userId)
    : {};
  return <OrderDetailClient initialOrder={order} production={production} />;
}
