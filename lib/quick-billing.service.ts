import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import {
  calculateQuickBill,
  type QuickBillLineInput,
  type QuickBillPaymentMode,
} from "@/lib/quick-billing";

export interface CreateQuickBillInput {
  idempotencyKey: string;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  paymentMode: QuickBillPaymentMode;
  items: QuickBillLineInput[];
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

function newInvoiceNumber(): string {
  const year = new Date().getFullYear();
  return `QB-${year}-${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`;
}

export async function createQuickBill(
  adminId: string,
  input: CreateQuickBillInput,
) {
  const existing = await prisma.quickBill.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    select: { id: true, invoiceNumber: true },
  });
  if (existing) return { ...existing, replayed: true };

  const totals = calculateQuickBill(input.items);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const invoice = await prisma.$transaction((tx) =>
        tx.quickBill.create({
          data: {
            invoiceNumber: newInvoiceNumber(),
            idempotencyKey: input.idempotencyKey,
            customerName: input.customerName || null,
            customerPhone: input.customerPhone || null,
            customerEmail: input.customerEmail || null,
            paymentMode: input.paymentMode,
            subtotal: totals.subtotal,
            gstAmount: totals.gstAmount,
            totalAmount: totals.totalAmount,
            totalCost: totals.totalCost,
            grossProfit: totals.grossProfit,
            profitMargin: totals.profitMargin,
            createdById: adminId,
            items: {
              create: totals.items.map((item) => ({
                productName: item.productName,
                category: item.category,
                description: item.description || null,
                quantity: item.quantity,
                costPrice: item.costPrice,
                sellingPrice: item.sellingPrice,
                gstPercentage: item.gstPercentage,
                priceIncludesGst: item.priceIncludesGst,
                taxableAmount: item.taxableAmount,
                gstAmount: item.gstAmount,
                totalAmount: item.totalAmount,
              })),
            },
            payments: {
              create: {
                paymentMode: input.paymentMode,
                amount: totals.totalAmount,
              },
            },
          },
          select: { id: true, invoiceNumber: true },
        }),
      );

      return { ...invoice, replayed: false };
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;

      const replay = await prisma.quickBill.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        select: { id: true, invoiceNumber: true },
      });
      if (replay) return { ...replay, replayed: true };
      if (attempt === 2) throw error;
    }
  }

  throw new Error("Unable to create a unique invoice number.");
}
