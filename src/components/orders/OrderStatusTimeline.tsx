import {
  Check,
  ClipboardList,
  PackageCheck,
  Printer,
  Truck,
  Box,
  CircleCheck,
  CircleX,
} from "lucide-react";
import {
  orderProgressStatuses,
  getOrderStatusLabel,
  type OrderStatus,
} from "@/lib/orders";

const icons = {
  pending: ClipboardList,
  confirmed: Box,
  printing: Printer,
  shipped: Truck,
  delivered: PackageCheck,
  completed: CircleCheck,
};

export function OrderStatusTimeline({
  currentStatus,
}: {
  currentStatus: OrderStatus;
}) {
  if (currentStatus === "cancelled")
    return (
      <div className="flex items-center gap-2 rounded-xl bg-stone-100 p-4 text-sm font-semibold">
        <CircleX size={18} aria-hidden />
        Order cancelled
      </div>
    );
  const current = orderProgressStatuses.indexOf(currentStatus);
  return (
    <ol
      aria-label="Order progress"
      className="grid grid-cols-3 gap-x-1 gap-y-4 md:grid-cols-1"
    >
      {orderProgressStatuses.map((status, index) => {
        const active = current === index;
        const done = current > index;
        const Icon = done ? Check : icons[status];
        return (
          <li
            key={status}
            aria-current={active ? "step" : undefined}
            className="flex flex-col items-center gap-2 text-center md:flex-row md:gap-4"
          >
            <span
              className={`grid size-9 place-items-center rounded-full ${done ? "bg-[#101111] text-white" : active ? "bg-[#ffbf32] text-black ring-4 ring-amber-100" : "border border-stone-300 text-stone-500"}`}
            >
              <Icon
                size={17}
                stroke={done ? "#fffdf7" : "currentColor"}
                aria-hidden
              />
            </span>
            <span
              className={`text-xs md:text-sm ${active ? "font-bold" : done ? "font-medium" : "text-stone-600"}`}
            >
              {done && <span className="sr-only">Completed step: </span>}
              {getOrderStatusLabel(status)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
