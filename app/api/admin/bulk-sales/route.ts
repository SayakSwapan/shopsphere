import { getAdminSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { createBulkSale, BulkSaleError } from "@/lib/bulk-sale.service";
import { MAX_QUICK_BILL_AMOUNT } from "@/lib/quick-billing";
import { sendQuickBillInvoiceEmail } from "@/lib/email/quick-bill-invoice-email";
import { NextResponse } from "next/server";
import { z } from "zod";

export const maxDuration = 60;

const commonLineFields = {
  quantity: z.number().int().min(1).max(10000),
  sellingPrice: z.number().finite().positive().max(MAX_QUICK_BILL_AMOUNT),
  priceIncludesGst: z.boolean(),
  description: z.string().trim().max(1000).nullable().optional(),
};

const lineSchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("CATALOG"),
    productId: z.string().min(1),
    variantId: z.string().min(1).nullable().optional(),
    applyGst: z.boolean(),
    ...commonLineFields,
  }),
  z.object({
    source: z.literal("CUSTOM"),
    productName: z.string().trim().min(1).max(160),
    category: z.string().trim().min(1).max(120),
    costPrice: z.number().finite().min(0).max(MAX_QUICK_BILL_AMOUNT),
    gstPercentage: z.number().finite().min(0).max(100),
    ...commonLineFields,
  }),
]);

const createSchema = z.object({
  idempotencyKey: z.string().uuid(),
  saleType: z.enum(["BULK_SALE", "RESALE"]).default("BULK_SALE"),
  customerName: z.string().trim().max(120).optional().nullable(),
  customerPhone: z.string().trim().max(30).optional().nullable(),
  customerEmail: z
    .union([z.literal(""), z.string().trim().toLowerCase().email().max(254)])
    .optional()
    .nullable()
    .transform((value) => (value ? value : null)),
  paymentMode: z.enum(["CASH", "UPI", "OTHER"]),
  items: z.array(lineSchema).min(1).max(100),
});

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 },
    );
  }

  const search = new URL(request.url).searchParams
    .get("search")
    ?.trim()
    .slice(0, 120);

  try {
    const products = await prisma.product.findMany({
      where: {
        status: true,
        ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
      },
      select: {
        id: true,
        name: true,
        costPrice: true,
        gstPercentage: true,
        stock: true,
        category: { select: { name: true } },
        productvariant: {
          select: {
            id: true,
            sku: true,
            stock: true,
            size: { select: { sizeName: true } },
            gender: { select: { name: true } },
          },
          orderBy: [{ gender: { name: "asc" } }, { size: { sizeName: "asc" } }],
        },
      },
      orderBy: { name: "asc" },
      take: 100,
    });

    return NextResponse.json({
      success: true,
      products: products.map((product) => ({
        id: product.id,
        name: product.name,
        category: product.category.name,
        costPrice: Number(product.costPrice),
        gstPercentage: Number(product.gstPercentage) || 0,
        stock: product.stock,
        variants: product.productvariant.map((variant) => ({
          id: variant.id,
          sku: variant.sku,
          stock: variant.stock,
          sizeName: variant.size.sizeName,
          genderName: variant.gender.name,
        })),
      })),
    });
  } catch (error) {
    console.error("BULK SALE PRODUCT LOOKUP ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load catalogue products." },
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
        message:
          parsed.error.issues[0]?.message || "Invalid bulk sale details.",
      },
      { status: 400 },
    );
  }

  try {
    const result = await createBulkSale(session.user.id, parsed.data);
    if (!result.replayed) {
      sendQuickBillInvoiceEmail(result.id).catch((error) =>
        console.error("BULK SALE INVOICE EMAIL ERROR:", error),
      );
    }
    return NextResponse.json(
      { success: true, ...result },
      { status: result.replayed ? 200 : 201 },
    );
  } catch (error) {
    if (error instanceof BulkSaleError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 400 },
      );
    }
    console.error("BULK SALE CREATE ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Unable to save this bulk sale." },
      { status: 500 },
    );
  }
}
