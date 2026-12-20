import "server-only";
import { createAdminSupabaseClient } from "./server";
import { boardFilter, type Board } from "./order-board";

export async function readOrderBoard(
  filter: unknown,
  page: number,
  limit: number,
  ids?: string[],
): Promise<Board> {
  const f = boardFilter.parse(filter);
  const { data, error } = await createAdminSupabaseClient().rpc(
    "admin_order_board",
    { f: { ...f, ids }, page_no: page, page_size: limit },
  );
  if (error || !data) {
    console.error("Order board read failed", error?.code);
    throw new Error(
      error?.code === "PGRST202"
        ? "Order dashboard database update is required."
        : "Could not load orders. Please retry.",
    );
  }
  return data;
}
