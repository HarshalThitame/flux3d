import { boardFilter, planSchema } from "@/lib/admin/order-board";
import { readOrderBoard } from "@/lib/admin/read-order-board";
import { z } from "zod";
import { NextResponse } from "next/server";
import { getAdminApiErrorResponse } from "@/lib/admin/api";
import { rateLimitResponse } from "@/lib/rate-limit";
import {
  AdminOrderStatusTransitionError,
  AdminOrdersFilter,
  batchUpdateOrderStatuses,
  getAdminOrdersData,
  getAdminOrdersStats,
  updateAdminOrderNotes,
  updateAdminOrderStatus,
  updateAdminOrderTracking,
} from "@/lib/admin/queries";
import { orderStatuses, type OrderStatus } from "@/lib/orders";
import { requireAdminRequest } from "@/lib/admin/request";
import { absoluteUrl } from "@/lib/site";
import { createAdminSupabaseClient } from "@/lib/admin/server";
import { logAdminAction } from "@/lib/admin/auditLog";
import { sendOrderShipped } from "@/lib/email/triggers";

async function getCustomerEmail(
  supabase: ReturnType<typeof createAdminSupabaseClient>,
  userId: string,
): Promise<string> {
  if (!userId) return "";
  const { data } = await supabase
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();
  return data?.email ?? "";
}

function parseFilterFromSearchParams(
  searchParams: URLSearchParams,
): AdminOrdersFilter {
  const rawQuery = searchParams.get("query") ?? "";
  const rawStatus = searchParams.get("status") ?? "";
  const rawPaymentStatus = searchParams.get("paymentStatus") ?? "";
  const dateFrom = searchParams.get("dateFrom") ?? undefined;
  const dateTo = searchParams.get("dateTo") ?? undefined;

  return {
    query: rawQuery || undefined,
    status: rawStatus && rawStatus !== "all" ? rawStatus : undefined,
    paymentStatus:
      rawPaymentStatus && rawPaymentStatus !== "all"
        ? rawPaymentStatus
        : undefined,
    customer: searchParams.get("customer") || undefined,
    material: searchParams.get("material") || undefined,
    postProcessing: searchParams.get("postProcessing") || undefined,
    dateFrom,
    dateTo,
  };
}

export async function GET(request: Request) {
  const auth = await requireAdminRequest();
  if ("response" in auth) return auth.response;

  const rateLimit = await rateLimitResponse(request, {
    prefix: "admin_orders_get",
    windowSeconds: 60,
    maxRequests: 120,
    userId: auth.user.id,
  });

  if (!rateLimit.success) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429 },
    );
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get("board") === "1") {
    const parsed = boardFilter.safeParse(Object.fromEntries(searchParams));
    const pagination = z
      .object({
        page: z.coerce.number().int().min(1).max(10000000),
        limit: z.coerce.number().int().min(1).max(100),
      })
      .safeParse({
        page: searchParams.get("page") ?? 1,
        limit: searchParams.get("limit") ?? 25,
      });
    if (!parsed.success || !pagination.success)
      return NextResponse.json(
        { error: "Check filters, dates and page size." },
        { status: 400 },
      );
    try {
      return NextResponse.json(
        await readOrderBoard(
          parsed.data,
          pagination.data.page,
          pagination.data.limit,
        ),
        { headers: { "Cache-Control": "private, no-store" } },
      );
    } catch (error) {
      return getAdminApiErrorResponse(error);
    }
  }
  const filter = parseFilterFromSearchParams(searchParams);
  const statsParam = searchParams.get("stats");

  if (statsParam === "true") {
    try {
      const stats = await getAdminOrdersStats(filter);
      return NextResponse.json(stats);
    } catch (error) {
      return getAdminApiErrorResponse(error);
    }
  }

  try {
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(
      500,
      Math.max(1, Number(searchParams.get("limit")) || 100),
    );
    const result = await getAdminOrdersData(page, limit, filter);
    return NextResponse.json({
      orders: result.orders,
      total: result.total,
      page,
      limit,
      filter,
    });
  } catch (error) {
    return getAdminApiErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdminRequest();
  if ("response" in auth) return auth.response;

  const cloned = request.clone();

  try {
    const body = (await cloned.json()) as {
      plan?: unknown;
      groupId?: string;
      status?: OrderStatus;
      notes?: string | null;
      cancellationReason?: string;
      tracking_number?: string | null;
      courier_name?: string | null;
      tracking_url?: string | null;
      batch?: boolean;
      groupIds?: string[];
    };

    const isBatch = body.batch && body.groupIds && body.status;

    const rateLimit = await rateLimitResponse(request, {
      prefix: isBatch ? "admin_orders_batch" : "admin_orders_patch",
      windowSeconds: 60,
      maxRequests: isBatch ? 10 : 30,
      userId: auth.user.id,
    });

    if (body.tracking_url) {
      try {
        const link = new URL(body.tracking_url);
        if (link.protocol !== "https:" || link.username || link.password)
          throw Error();
      } catch {
        return NextResponse.json(
          { error: "Use a valid HTTPS tracking link." },
          { status: 400 },
        );
      }
    }
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: "Rate limit exceeded." },
        { status: 429 },
      );
    }

    if ("plan" in body) {
      const plan = planSchema.safeParse(body.plan);
      if (!plan.success)
        return NextResponse.json(
          { error: plan.error.issues[0].message },
          { status: 400 },
        );
      const { error } = await createAdminSupabaseClient().rpc(
        "save_order_print_plan",
        { ...plan.data, actor: auth.user.id },
      );
      if (error)
        return NextResponse.json(
          {
            error:
              error.code === "40001"
                ? "Another admin changed this plan. Reopen the order."
                : "Plan could not be saved. Check order and payment status.",
          },
          { status: 409 },
        );
      return NextResponse.json({ saved: true });
    }
    // ── Batch status update ──
    if (body.batch && body.groupIds && body.status) {
      if (!orderStatuses.includes(body.status)) {
        return NextResponse.json({ error: "Invalid status." }, { status: 400 });
      }
      if (
        !z.array(z.uuid()).min(1).max(100).safeParse(body.groupIds).success ||
        new Set(body.groupIds).size !== body.groupIds.length
      ) {
        return NextResponse.json(
          { error: "Select 1–100 distinct orders." },
          { status: 400 },
        );
      }

      const updates = body.groupIds.map((groupId) => ({
        groupId,
        status: body.status!,
        cancellationReason: body.cancellationReason,
      }));

      const result = await batchUpdateOrderStatuses(updates, auth.user.id);

      return NextResponse.json({ result });
    }

    if (!body.groupId) {
      return NextResponse.json(
        { error: "Group id is required." },
        { status: 400 },
      );
    }

    if (body.status && !orderStatuses.includes(body.status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }

    const supabase = createAdminSupabaseClient();

    // ── Status update ──
    if (body.status) {
      const { data: oldRows } = await supabase
        .from("orders")
        .select(
          "id, group_id, status, status_timestamps, full_name, user_id, tracking_number, courier_name, tracking_url",
        )
        .or(`group_id.eq.${body.groupId},id.eq.${body.groupId}`);

      const order = await updateAdminOrderStatus(
        body.groupId,
        body.status,
        body.cancellationReason,
      );

      await logAdminAction({
        admin_id: auth.user.id,
        action: "update_order_status",
        target_type: "order",
        target_id: body.groupId,
        old_value: oldRows ?? null,
        new_value: { status: body.status },
      });

      // Trigger OrderShipped email when transitioning to 'shipped'
      if (body.status === "shipped") {
        const firstRow = oldRows?.[0] as Record<string, unknown> | undefined;
        const userId = String(firstRow?.user_id ?? "");

        // Save tracking fields if sent with the status update
        if (
          "tracking_number" in body ||
          "courier_name" in body ||
          "tracking_url" in body
        ) {
          await supabase
            .from("orders")
            .update({
              tracking_number: body.tracking_number ?? null,
              courier_name: body.courier_name ?? null,
              tracking_url: body.tracking_url ?? null,
              updated_at: new Date().toISOString(),
            })
            .or(`group_id.eq.${body.groupId},id.eq.${body.groupId}`);

          order.tracking_number = body.tracking_number ?? null;
          order.courier_name = body.courier_name ?? null;
          order.tracking_url = body.tracking_url ?? null;
        }

        const customerEmail = await getCustomerEmail(supabase, userId);
        const trackingNumber = String(
          order.tracking_number ??
            firstRow?.tracking_number ??
            body.tracking_number ??
            "",
        );
        const courierName = String(
          order.courier_name ??
            firstRow?.courier_name ??
            body.courier_name ??
            "",
        );
        const trackingUrl = String(
          order.tracking_url ??
            firstRow?.tracking_url ??
            body.tracking_url ??
            "",
        );
        const customerName = String(
          order.fullName ?? firstRow?.full_name ?? "Customer",
        );

        if (trackingNumber && courierName && customerEmail) {
          sendOrderShipped(
            userId,
            customerEmail,
            order.orderNumber,
            customerName,
            order.items.map((it) => ({
              name: it.fileName || "3D Print",
              material: order.material,
              color: order.color,
              quantity: it.quantity,
            })),
            trackingNumber,
            courierName,
            trackingUrl || "#",
          ).catch((err) => {
            console.error(
              "[api/admin/orders] Failed to enqueue OrderShipped email:",
              err,
            );
          });
        }
      }

      if (body.status === "printing") {
        const firstRow = oldRows?.[0] as Record<string, unknown> | undefined;
        const userId = String(firstRow?.user_id ?? "");
        const customerEmail = await getCustomerEmail(supabase, userId);
        const customerName = String(
          order.fullName ?? firstRow?.full_name ?? "Customer",
        );
        if (customerEmail) {
          const { sendProductionStarted } =
            await import("@/lib/email/triggers");
          sendProductionStarted(
            userId,
            customerEmail,
            order.orderNumber,
            customerName,
          ).catch((err) => {
            console.error(
              "[api/admin/orders] Failed to enqueue ProductionStarted email:",
              err,
            );
          });
        }
      }

      if (body.status === "delivered") {
        const firstRow = oldRows?.[0] as Record<string, unknown> | undefined;
        const userId = String(firstRow?.user_id ?? "");
        const customerEmail = await getCustomerEmail(supabase, userId);
        const customerName = String(
          order.fullName ?? firstRow?.full_name ?? "Customer",
        );
        if (customerEmail) {
          const { sendDeliveryConfirmation } =
            await import("@/lib/email/triggers");
          sendDeliveryConfirmation(
            userId,
            customerEmail,
            order.orderNumber,
            customerName,
            absoluteUrl("/3d-shop/orders"),
          ).catch((err) => {
            console.error(
              "[api/admin/orders] Failed to enqueue DeliveryConfirmation email:",
              err,
            );
          });
        }
      }

      return NextResponse.json({
        order,
        emailTriggered: ["shipped", "printing", "delivered"].includes(
          body.status,
        ),
      });
    }

    // ── Notes update ──
    if ("notes" in body) {
      const { data: oldRows } = await supabase
        .from("orders")
        .select("id, group_id, notes")
        .or(`group_id.eq.${body.groupId},id.eq.${body.groupId}`);
      const order = await updateAdminOrderNotes(
        body.groupId,
        body.notes?.trim() ? body.notes.trim() : null,
      );
      await logAdminAction({
        admin_id: auth.user.id,
        action: "update_order_notes",
        target_type: "order",
        target_id: body.groupId,
        old_value: oldRows ?? null,
        new_value: { notes: body.notes?.trim() || null },
      });
      return NextResponse.json({ order });
    }

    // ── Tracking update ──
    if (
      "tracking_number" in body ||
      "courier_name" in body ||
      "tracking_url" in body
    ) {
      const { data: oldRows } = await supabase
        .from("orders")
        .select(
          "id, group_id, tracking_number, courier_name, tracking_url, status, full_name, user_id",
        )
        .or(`group_id.eq.${body.groupId},id.eq.${body.groupId}`);

      const order = await updateAdminOrderTracking(body.groupId, {
        tracking_number: body.tracking_number,
        courier_name: body.courier_name,
        tracking_url: body.tracking_url,
      });

      await logAdminAction({
        admin_id: auth.user.id,
        action: "update_order_tracking",
        target_type: "order",
        target_id: body.groupId,
        old_value: oldRows ?? null,
        new_value: {
          tracking_number: body.tracking_number,
          courier_name: body.courier_name,
          tracking_url: body.tracking_url,
        },
      });

      // If order is already shipped and tracking was just added, trigger email
      const firstRow = oldRows?.[0] as Record<string, unknown> | undefined;
      const currentStatus = String(order.status ?? firstRow?.status ?? "");
      if (currentStatus === "shipped") {
        const userId = String(firstRow?.user_id ?? "");
        const customerEmail = await getCustomerEmail(supabase, userId);
        const trackingNumber = String(order.tracking_number ?? "");
        const courierName = String(order.courier_name ?? "");
        const trackingUrl = String(order.tracking_url ?? "");
        const customerName = String(
          order.fullName ?? firstRow?.full_name ?? "Customer",
        );

        if (trackingNumber && courierName && customerEmail) {
          sendOrderShipped(
            userId,
            customerEmail,
            order.orderNumber,
            customerName,
            order.items.map((it) => ({
              name: it.fileName || "3D Print",
              material: order.material,
              color: order.color,
              quantity: it.quantity,
            })),
            trackingNumber,
            courierName,
            trackingUrl || "#",
          ).catch((err) => {
            console.error(
              "[api/admin/orders] Failed to enqueue OrderShipped email:",
              err,
            );
          });
        }
      }

      return NextResponse.json({ order });
    }

    return NextResponse.json(
      { error: "Status, notes, or tracking fields are required." },
      { status: 400 },
    );
  } catch (error) {
    if (error instanceof AdminOrderStatusTransitionError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return getAdminApiErrorResponse(error);
  }
}
