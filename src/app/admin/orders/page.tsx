import { Suspense } from "react";
import OrdersListClient from "./OrdersListClient";
import AdminOrdersLoading from "./loading";

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<AdminOrdersLoading />}>
      <OrdersListClient />
    </Suspense>
  );
}
