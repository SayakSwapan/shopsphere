import { notFound } from "next/navigation";
import PageContainer from "@/components/admin/common/page-container";
import QuickBillInvoice, {
  type QuickBillInvoiceData,
} from "@/components/admin/quick-billing/quick-bill-invoice";
import { prisma } from "@/lib/prisma";
import { getInvoiceBusiness, getSiteSettings } from "@/lib/site-settings";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function QuickBillDetailPage({ params }: Props) {
  const { id } = await params;
  const [record, settings] = await Promise.all([
    prisma.quickBill.findUnique({
      where: { id },
      include: { items: { orderBy: { createdAt: "asc" } } },
    }),
    getSiteSettings(),
  ]);
  if (!record) notFound();
  const business = getInvoiceBusiness(settings);

  const bill: QuickBillInvoiceData = {
    id: record.id,
    business: {
      name: business.name,
      legalName: business.legalName ?? null,
      gstin: business.gstin ?? null,
      address: business.address ?? null,
      phone: business.phone ?? null,
      email: business.email ?? null,
    },
    invoiceNumber: record.invoiceNumber,
    saleType: record.saleType,
    customerName: record.customerName,
    customerPhone: record.customerPhone,
    customerEmail: record.customerEmail,
    paymentMode: record.paymentMode,
    subtotal: Number(record.subtotal),
    gstAmount: Number(record.gstAmount),
    totalAmount: Number(record.totalAmount),
    totalCost: Number(record.totalCost),
    grossProfit: Number(record.grossProfit),
    profitMargin: Number(record.profitMargin),
    createdAt: record.createdAt.toISOString(),
    items: record.items.map((item) => ({
      id: item.id,
      productName: item.productName,
      category: item.category,
      description: item.description,
      quantity: item.quantity,
      costPrice: Number(item.costPrice),
      sellingPrice: Number(item.sellingPrice),
      gstPercentage: Number(item.gstPercentage),
      priceIncludesGst: item.priceIncludesGst,
      taxableAmount: Number(item.taxableAmount),
      gstAmount: Number(item.gstAmount),
      totalAmount: Number(item.totalAmount),
    })),
  };

  return (
    <PageContainer>
      <QuickBillInvoice bill={bill} />
    </PageContainer>
  );
}
