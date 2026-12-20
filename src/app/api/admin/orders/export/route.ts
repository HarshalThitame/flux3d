import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit/js/pdfkit.standalone";
import {
  boardFilter,
  sources,
  type BoardRow,
  type BoardFilter,
} from "@/lib/admin/order-board";
import { readOrderBoard } from "@/lib/admin/read-order-board";
import { z } from "zod";
import { requireAdminRequest } from "@/lib/admin/request";
import { rateLimitResponse } from "@/lib/rate-limit";
import { formatDate, formatMoney } from "@/app/admin/orders/order-ui";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_EXPORT_ROWS = 5000;

export async function POST(request: Request) {
  const auth = await requireAdminRequest();
  if (auth.response) return auth.response;

  const rateLimit = await rateLimitResponse(request, {
    prefix: "admin_orders_export",
    windowSeconds: 300,
    maxRequests: 20,
    userId: auth.user.id,
  });

  if (!rateLimit.success) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again later." },
      { status: 429 },
    );
  }

  let body: {
    format?: "csv" | "xlsx" | "pdf";
    groupIds?: string[];
    filter?: BoardFilter;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const format = body.format ?? "xlsx";
  if (!["csv", "xlsx", "pdf"].includes(format)) {
    return NextResponse.json({ error: "Unsupported format." }, { status: 400 });
  }

  try {
    const parsed = boardFilter.safeParse(body.filter ?? { source: "quote" });
    const ids = z
      .array(z.uuid())
      .min(1)
      .max(100)
      .optional()
      .safeParse(body.groupIds);
    if (!parsed.success || !ids.success)
      return NextResponse.json(
        { error: "Invalid export filters." },
        { status: 400 },
      );
    const result = await readOrderBoard(
      { source: "quote", ...parsed.data },
      1,
      MAX_EXPORT_ROWS,
      ids.data,
    );
    if (result.total > MAX_EXPORT_ROWS)
      return NextResponse.json(
        { error: "Narrow your filters to 5,000 orders or fewer." },
        { status: 400 },
      );
    const orders = result.rows;
    if (orders.length === 0) {
      return NextResponse.json(
        { error: "No orders matched the export criteria." },
        { status: 400 },
      );
    }

    const { buffer, contentType, extension } = await generateExport(
      orders,
      format,
    );
    const filename = `flux3d-orders-${new Date().toISOString().slice(0, 10)}.${extension}`;

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(buffer.byteLength),
      },
    });
  } catch (error) {
    console.error("Order export failed:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Export failed.",
      },
      { status: 500 },
    );
  }
}

function buildRow(o: BoardRow) {
  return {
    "Order Number": o.number ?? o.id,
    "Group ID": o.id,
    Source: sources[o.source],
    Workflow: o.kind,
    Customer: o.customer ?? "",
    Phone: o.phone ?? "",
    Files: o.items?.map((i) => i.file).join("; ") ?? "",
    Materials: o.materials?.join("; ") ?? "",
    Colors: o.items?.map((i) => i.color).join("; ") ?? "",
    Status: o.stage,
    "Payment Status": o.payment,
    "Grand Total": o.amount,
    "Total Price": o.final_price,
    "Discount Amount": o.discount,
    "Delivery Charge": o.delivery,
    "Tracking Number": o.tracking ?? "",
    Courier: o.courier ?? "",
    "Created At": o.placed,
    Printer: o.printer ?? "",
    Dispatch: o.dispatch_at ?? "",
    "Print Stage": o.production ?? "",
    Reprints: o.reprints ?? 0,
    Test: Boolean(o.test),
  };
}
async function generateExport(
  orders: BoardRow[],
  format: "csv" | "xlsx" | "pdf",
) {
  const rows = orders.map(buildRow);

  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Flux3D";
    const worksheet = workbook.addWorksheet("Orders");
    worksheet.columns = Object.keys(rows[0]).map((key) => ({
      header: key,
      key,
    }));
    for (const row of rows) {
      worksheet.addRow(row);
    }
    const buffer = await workbook.xlsx.writeBuffer();
    return {
      buffer: new Uint8Array(buffer as ArrayBuffer),
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension: "xlsx",
    };
  }

  if (format === "csv") {
    const header = Object.keys(rows[0]);
    const csvRows = rows.map((row) =>
      header
        .map(
          (key) =>
            `"${String(row[key as keyof typeof row] ?? "")
              .replace(/^(?=\s*[=+@-])/, "'")
              .replace(/"/g, '""')}"`,
        )
        .join(","),
    );
    const csv = "\uFEFF" + [header.join(","), ...csvRows].join("\n");
    return {
      buffer: new TextEncoder().encode(csv),
      contentType: "text/csv;charset=utf-8",
      extension: "csv",
    };
  }

  // PDF
  const doc = new PDFDocument({ size: "A4", margin: 40, bufferPages: true });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  doc.fontSize(18).text("Flux3D — Orders Export", { align: "center" });
  doc.moveDown(0.5);
  doc.fontSize(9).fillColor("#666666");
  doc.text(
    `Generated ${new Date().toLocaleString("en-IN")} · ${orders.length} orders`,
    { align: "center" },
  );
  doc.moveDown(1);

  const tableLeft = 40;
  const cellPadding = 4;
  const columns = [
    { label: "Order#", width: 62 },
    { label: "Customer", width: 128 },
    { label: "Status", width: 68 },
    { label: "Grand Total", width: 84 },
    { label: "Created At", width: 133 },
  ];
  const rowHeight = 16;

  function cellFor(order: BoardRow, index: number) {
    const values = [
      order.number ?? order.id,
      order.customer ?? "",
      order.stage,
      formatMoney(order.amount),
      formatDate(order.placed),
    ];
    return values[index];
  }

  function fitText(text: string, width: number, size: number) {
    let candidate = text;
    doc.fontSize(size);
    while (
      candidate.length > 1 &&
      doc.widthOfString(candidate) > width - cellPadding * 2
    ) {
      candidate = candidate.slice(0, -1);
    }
    return candidate.length < text.length ? `${candidate}…` : candidate;
  }

  const drawHeader = () => {
    doc.fillColor("#4C1D95");
    let x = tableLeft;
    const y = doc.y;
    columns.forEach((column) => {
      doc.fontSize(9).text(column.label, x + cellPadding, y, {
        width: column.width - cellPadding * 2,
        lineBreak: false,
      });
      x += column.width;
    });
    doc.moveDown(0.7);
  };

  const drawRow = (order: BoardRow) => {
    if (doc.y > 795 - rowHeight) {
      doc.addPage();
      drawHeader();
    }
    doc.fillColor("#111827");
    const y = doc.y;
    let x = tableLeft;
    columns.forEach((column, i) => {
      const value = fitText(cellFor(order, i), column.width, 8.5);
      doc.fontSize(8.5).text(value, x + cellPadding, y, {
        width: column.width - cellPadding * 2,
        lineBreak: false,
      });
      x += column.width;
    });
    doc.moveDown(rowHeight / 12);
  };

  drawHeader();
  for (const order of orders) {
    drawRow(order);
  }

  doc.end();
  const buffer = await done;
  return {
    buffer: new Uint8Array(buffer),
    contentType: "application/pdf",
    extension: "pdf",
  };
}
