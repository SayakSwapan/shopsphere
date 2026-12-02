import { getAdminSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { createQuickBill } from "@/lib/quick-billing.service";
import { calculateQuickBill, MAX_QUICK_BILL_AMOUNT } from "@/lib/quick-billing";
import { sendQuickBillInvoiceEmail } from "@/lib/email/quick-bill-invoice-email";
import { NextResponse } from "next/server";
import { z } from "zod";

const lineSchema = z.object({
  productName: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  quantity: z.number().int().min(1).max(10000),
  costPrice: z.number().finite().min(0).max(MAX_QUICK_BILL_AMOUNT),
  sellingPrice: z.number().finite().positive().max(MAX_QUICK_BILL_AMOUNT),
  gstPercentage: z.number().finite().min(0).max(100),
  priceIncludesGst: z.boolean(),
});

const createSchema = z
  .object({
    idempotencyKey: z.string().uuid(),
    customerName: z.string().trim().max(120).optional().nullable(),
    customerPhone: z.string().trim().max(30).optional().nullable(),
    customerEmail: z
      .union([z.literal(""), z.string().trim().toLowerCase().email().max(254)])
      .optional()
      .nullable()
      .transform((value) => (value ? value : null)),
    paymentMode: z.enum(["CASH", "UPI", "OTHER"]),
    items: z.array(lineSchema).min(1).max(100),
  })
  .superRefine((bill, context) => {
    const totals = calculateQuickBill(bill.items);
    const storedAmounts = [
      totals.subtotal,
      totals.gstAmount,
      totals.totalAmount,
      totals.totalCost,
      totals.grossProfit,
      ...totals.items.flatMap((item) => [
        item.taxableAmount,
        item.gstAmount,
        item.totalAmount,
        item.totalCost,
      ]),
    ];

    if (
      storedAmounts.some((amount) => Math.abs(amount) > MAX_QUICK_BILL_AMOUNT)
    ) {
      context.addIssue({
        code: "custom",
        path: ["items"],
        message: "Bill totals exceed the maximum supported invoice amount.",
      });
    }
    if (Math.abs(totals.profitMargin) > 99_999.99) {
      context.addIssue({
        code: "custom",
        path: ["items"],
        message: "The profit margin is outside the supported range.",
      });
    }
  });

function parseDate(value: string | null, endOfDay = false): Date | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(
    `${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`,
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 },
    );
  }

  const params = new URL(request.url).searchParams;
  const search = (params.get("search") || "").trim().slice(0, 120);
  const mode = params.get("paymentMode");
  const saleType = params.get("saleType");
  const fromValue = params.get("from");
  const toValue = params.get("to");
  const from = parseDate(fromValue);
  const to = parseDate(toValue, true);

  if ((fromValue && !from) || (toValue && !to)) {
    return NextResponse.json(
      { success: false, message: "Dates must use YYYY-MM-DD format." },
      { status: 400 },
    );
  }
  if (from && to && from > to) {
    return NextResponse.json(
      {
        success: false,
        message: "The start date must be before the end date.",
      },
      { status: 400 },
    );
  }
  if (mode && !["CASH", "UPI", "OTHER"].includes(mode)) {
    return NextResponse.json(
      { success: false, message: "Invalid payment mode." },
      { status: 400 },
    );
  }
  if (saleType && !["QUICK_BILL", "BULK_SALE", "RESALE"].includes(saleType)) {
    return NextResponse.json(
      { success: false, message: "Invalid sale type." },
      { status: 400 },
    );
  }

  try {
    const bills = await prisma.quickBill.findMany({
      where: {
        ...(mode ? { paymentMode: mode as "CASH" | "UPI" | "OTHER" } : {}),
        ...(saleType
          ? {
              saleType: saleType as "QUICK_BILL" | "BULK_SALE" | "RESALE",
            }
          : {}),
        ...(from || to
          ? {
              createdAt: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
        ...(search
          ? {
              OR: [
                { invoiceNumber: { contains: search, mode: "insensitive" } },
                { customerName: { contains: search, mode: "insensitive" } },
                { customerPhone: { contains: search } },
                { customerEmail: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        invoiceNumber: true,
        saleType: true,
        customerName: true,
        customerPhone: true,
        customerEmail: true,
        paymentMode: true,
        subtotal: true,
        gstAmount: true,
        totalAmount: true,
        totalCost: true,
        grossProfit: true,
        profitMargin: true,
        createdAt: true,
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    });

    return NextResponse.json({
      success: true,
      data: bills.map((bill) => ({
        ...bill,
        subtotal: Number(bill.subtotal),
        gstAmount: Number(bill.gstAmount),
        totalAmount: Number(bill.totalAmount),
        totalCost: Number(bill.totalCost),
        grossProfit: Number(bill.grossProfit),
        profitMargin: Number(bill.profitMargin),
        createdAt: bill.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("QUICK BILL LIST ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load quick bills." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid bill details.",
      },
      { status: 400 },
    );
  }

  try {
    const result = await createQuickBill(session.user.id, parsed.data);
    if (!result.replayed) {
      sendQuickBillInvoiceEmail(result.id).catch((error) =>
        console.error("QUICK BILL INVOICE EMAIL ERROR:", error),
      );
    }
    return NextResponse.json(
      { success: true, ...result },
      { status: result.replayed ? 200 : 201 },
    );
  } catch (error) {
    console.error("QUICK BILL CREATE ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Unable to save this invoice." },
      { status: 500 },
    );
  }
}
