import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  calculateQuickBill,
  MAX_QUICK_BILL_AMOUNT,
  type QuickBillPaymentMode,
} from "@/lib/quick-billing";

type BulkSaleItemInput =
  | {
      source: "CATALOG";
      productId: string;
      variantId?: string | null;
      applyGst: boolean;
      quantity: number;
      sellingPrice: number;
      priceIncludesGst: boolean;
      description?: string | null;
    }
  | {
      source: "CUSTOM";
      productName: string;
      category: string;
      costPrice: number;
      gstPercentage: number;
      quantity: number;
      sellingPrice: number;
      priceIncludesGst: boolean;
      description?: string | null;
    };

export interface CreateBulkSaleInput {
  idempotencyKey: string;
  saleType: "BULK_SALE" | "RESALE";
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  paymentMode: QuickBillPaymentMode;
  items: BulkSaleItemInput[];
}

export class BulkSaleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BulkSaleError";
  }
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

function validateTotals(totals: ReturnType<typeof calculateQuickBill>) {
  const amounts = [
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

  if (amounts.some((amount) => Math.abs(amount) > MAX_QUICK_BILL_AMOUNT)) {
    throw new BulkSaleError(
      "Sale totals exceed the maximum supported invoice amount.",
    );
  }
  if (Math.abs(totals.profitMargin) > 99_999.99) {
    throw new BulkSaleError(
      "The profit margin is outside the supported range.",
    );
  }
}

export async function createBulkSale(
  adminId: string,
  input: CreateBulkSaleInput,
) {
  const existing = await prisma.quickBill.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    select: { id: true, invoiceNumber: true },
  });
  if (existing) return { ...existing, replayed: true };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const createSale = async (tx: Prisma.TransactionClient) => {
        const replay = await tx.quickBill.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          select: { id: true, invoiceNumber: true },
        });
        if (replay) return { ...replay, replayed: true };

        const productIds = [
          ...new Set(
            input.items.flatMap((item) =>
              item.source === "CATALOG" ? [item.productId] : [],
            ),
          ),
        ];
        const products = productIds.length
          ? await tx.product.findMany({
              where: { id: { in: productIds } },
              select: {
                id: true,
                name: true,
                category: { select: { name: true } },
                costPrice: true,
                gstPercentage: true,
                status: true,
                productvariant: {
                  select: {
                    id: true,
                    stock: true,
                    sku: true,
                    size: { select: { sizeName: true } },
                    gender: { select: { name: true } },
                  },
                },
              },
            })
          : [];
        const productsById = new Map(
          products.map((product) => [product.id, product] as const),
        );

        const resolvedItems = input.items.map((item) => {
          if (item.source === "CUSTOM") {
            return {
              productId: null,
              variantId: null,
              item: {
                productName: item.productName,
                category: item.category,
                description: item.description || null,
                quantity: item.quantity,
                costPrice: item.costPrice,
                sellingPrice: item.sellingPrice,
                gstPercentage: item.gstPercentage,
                priceIncludesGst: item.priceIncludesGst,
              },
            };
          }

          const product = productsById.get(item.productId);
          if (!product || !product.status) {
            throw new BulkSaleError(
              "A selected catalogue product is unavailable. Refresh the product list and try again.",
            );
          }

          const variantId = item.variantId || null;
          const variant = variantId
            ? product.productvariant.find((entry) => entry.id === variantId)
            : null;
          if (variantId && !variant) {
            throw new BulkSaleError(
              `The selected size or variant is invalid for "${product.name}".`,
            );
          }
          if (!variantId && product.productvariant.length > 0) {
            throw new BulkSaleError(
              `Choose a size or variant for "${product.name}".`,
            );
          }

          const variantDescription = variant
            ? [
                `${variant.gender.name} / ${variant.size.sizeName}`,
                variant.sku ? `SKU: ${variant.sku}` : null,
              ]
                .filter(Boolean)
                .join(" — ")
            : null;
          const description = [item.description, variantDescription]
            .filter(Boolean)
            .join(" — ");

          return {
            productId: product.id,
            variantId,
            item: {
              productName: product.name,
              category: product.category.name,
              description: description || null,
              quantity: item.quantity,
              costPrice: Number(product.costPrice),
              sellingPrice: item.sellingPrice,
              gstPercentage: item.applyGst
                ? Number(product.gstPercentage) || 0
                : 0,
              priceIncludesGst: item.priceIncludesGst,
            },
          };
        });

        const totals = calculateQuickBill(
          resolvedItems.map(({ item }) => item),
        );
        validateTotals(totals);

        const productQuantities = new Map<string, number>();
        const variantQuantities = new Map<string, number>();
        for (const resolved of resolvedItems) {
          if (!resolved.productId) continue;
          productQuantities.set(
            resolved.productId,
            (productQuantities.get(resolved.productId) ?? 0) +
              resolved.item.quantity,
          );
          if (resolved.variantId) {
            variantQuantities.set(
              resolved.variantId,
              (variantQuantities.get(resolved.variantId) ?? 0) +
                resolved.item.quantity,
            );
          }
        }

        const productStockAfter = new Map<string, number>();
        const variantStockAfter = new Map<string, number>();

        for (const [productId, quantity] of [...productQuantities].sort(
          ([left], [right]) => left.localeCompare(right),
        )) {
          const product = productsById.get(productId);
          if (!product) {
            throw new BulkSaleError(
              "A selected catalogue product is unavailable.",
            );
          }
          const [updated] = await tx.product.updateManyAndReturn({
            where: { id: productId, status: true, stock: { gte: quantity } },
            data: {
              stock: { decrement: quantity },
              totalSold: { increment: quantity },
            },
            select: { stock: true },
          });
          if (!updated) {
            throw new BulkSaleError(
              `Insufficient stock available for "${product.name}". Refresh stock and try again.`,
            );
          }
          productStockAfter.set(productId, updated.stock);
        }

        for (const [variantId, quantity] of [...variantQuantities].sort(
          ([left], [right]) => left.localeCompare(right),
        )) {
          const [updated] = await tx.productvariant.updateManyAndReturn({
            where: { id: variantId, stock: { gte: quantity } },
            data: { stock: { decrement: quantity } },
            select: { stock: true },
          });
          if (!updated) {
            const productName =
              resolvedItems.find((item) => item.variantId === variantId)?.item
                .productName ?? "selected product";
            throw new BulkSaleError(
              `Insufficient variant stock available for "${productName}". Refresh stock and try again.`,
            );
          }
          variantStockAfter.set(variantId, updated.stock);
        }

        const invoiceNumber = newInvoiceNumber();
        const invoice = await tx.quickBill.create({
          data: {
            invoiceNumber,
            idempotencyKey: input.idempotencyKey,
            saleType: input.saleType,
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
              create: resolvedItems.map((resolved, index) => {
                const calculated = totals.items[index];
                return {
                  productId: resolved.productId,
                  variantId: resolved.variantId,
                  ...resolved.item,
                  taxableAmount: calculated.taxableAmount,
                  gstAmount: calculated.gstAmount,
                  totalAmount: calculated.totalAmount,
                };
              }),
            },
            payments: {
              create: {
                paymentMode: input.paymentMode,
                amount: totals.totalAmount,
              },
            },
          },
          select: { id: true, invoiceNumber: true },
        });

        const productStockRemaining = new Map(
          [...productStockAfter].map(([productId, stock]) => [
            productId,
            stock + (productQuantities.get(productId) ?? 0),
          ]),
        );
        const variantStockRemaining = new Map(
          [...variantStockAfter].map(([variantId, stock]) => [
            variantId,
            stock + (variantQuantities.get(variantId) ?? 0),
          ]),
        );

        const stockMovements = [];
        for (const resolved of resolvedItems) {
          if (!resolved.productId) continue;
          const product = productsById.get(resolved.productId);
          if (!product) {
            throw new Error("Unable to resolve catalogue stock movement.");
          }

          const stockBefore = resolved.variantId
            ? variantStockRemaining.get(resolved.variantId)
            : productStockRemaining.get(resolved.productId);
          if (stockBefore === undefined) {
            throw new Error("Unable to determine stock movement quantity.");
          }
          const stockAfter = stockBefore - resolved.item.quantity;

          stockMovements.push({
            id: randomUUID(),
            productId: resolved.productId,
            variantId: resolved.variantId,
            orderType: "OFFLINE" as const,
            type: "SALE" as const,
            quantity: resolved.item.quantity,
            note: `${input.saleType === "RESALE" ? "Resale" : "Bulk sale"} (${input.paymentMode}) — ${resolved.item.quantity} × ${resolved.item.productName}`,
            referenceOrder: invoiceNumber,
            beforeQuantity: stockBefore,
            afterQuantity: stockAfter,
          });

          if (resolved.variantId) {
            variantStockRemaining.set(resolved.variantId, stockAfter);
          } else {
            productStockRemaining.set(resolved.productId, stockAfter);
          }
        }
        if (stockMovements.length > 0) {
          await tx.stockmovement.createMany({ data: stockMovements });
        }

        return { ...invoice, replayed: false };
      };
      return await prisma.$transaction(createSale, {
        maxWait: 10_000,
        timeout: 55_000,
      });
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

  throw new Error("Unable to create a unique bulk sale invoice.");
}
