import type { InvoiceBusiness } from "@/lib/site-settings";
import { buildOfflineInvoicePdf } from "@/lib/orders/offline-invoice-pdf";

export interface QuickBillPdfInput {
  business: InvoiceBusiness;
  invoiceNumber: string;
  createdAt: Date;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  paymentMode: string;
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
  items: {
    productName: string;
    category: string;
    quantity: number;
    sellingPrice: number;
    priceIncludesGst: boolean;
    gstPercentage: number;
    taxableAmount: number;
    gstAmount: number;
    totalAmount: number;
  }[];
}

export async function buildQuickBillPdf(
  input: QuickBillPdfInput,
): Promise<Buffer> {
  const paymentLabel =
    input.paymentMode === "CASH"
      ? "Cash"
      : input.paymentMode === "UPI"
        ? "UPI"
        : "Other";

  return buildOfflineInvoicePdf({
    business: input.business,
    orderNumber: input.invoiceNumber,
    createdAt: input.createdAt,
    paymentMethodLabel: paymentLabel,
    customer: {
      name: input.customerName || "Walk-in Customer",
      phone: input.customerPhone,
      email: input.customerEmail,
    },
    items: input.items.map((item) => {
      const rateInclGst = item.priceIncludesGst
        ? item.sellingPrice
        : item.sellingPrice * (1 + item.gstPercentage / 100);
      return {
        productName: item.productName,
        variant: item.category,
        quantity: item.quantity,
        rateInclGst,
        gstPercent: item.gstPercentage,
        gstAmount: item.gstAmount,
        amount: item.totalAmount,
      };
    }),
    subtotal: input.subtotal,
    gst: input.gstAmount,
    paidAmount: input.totalAmount,
    isPartial: false,
    total: input.totalAmount,
  });
}
