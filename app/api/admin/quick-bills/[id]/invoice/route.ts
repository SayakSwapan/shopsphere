import { getAdminSession } from "@/lib/admin-auth";
import { buildQuickBillPdf } from "@/lib/quick-bill-pdf";
import { getInvoiceBusiness, getSiteSettings } from "@/lib/site-settings";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

interface Context {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, { params }: Context) {
  const session = await getAdminSession();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 },
    );
  }

  try {
    const { id } = await params;
    const [bill, settings] = await Promise.all([
      prisma.quickBill.findUnique({
        where: { id },
        include: { items: { orderBy: { createdAt: "asc" } } },
      }),
      getSiteSettings(),
    ]);

    if (!bill) {
      return NextResponse.json(
        { success: false, message: "Invoice not found." },
        { status: 404 },
      );
    }

    const pdf = await buildQuickBillPdf({
      business: getInvoiceBusiness(settings),
      invoiceNumber: bill.invoiceNumber,
      createdAt: bill.createdAt,
      customerName: bill.customerName,
      customerPhone: bill.customerPhone,
      paymentMode: bill.paymentMode,
      subtotal: Number(bill.subtotal),
      gstAmount: Number(bill.gstAmount),
      totalAmount: Number(bill.totalAmount),
      items: bill.items.map((item) => ({
        productName: item.productName,
        category: item.category,
        quantity: item.quantity,
        sellingPrice: Number(item.sellingPrice),
        priceIncludesGst: item.priceIncludesGst,
        gstPercentage: Number(item.gstPercentage),
        taxableAmount: Number(item.taxableAmount),
        gstAmount: Number(item.gstAmount),
        totalAmount: Number(item.totalAmount),
      })),
    });

    const inline = new URL(request.url).searchParams.get("inline") === "1";
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="Invoice-${bill.invoiceNumber}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("QUICK BILL PDF ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Failed to generate invoice PDF." },
      { status: 500 },
    );
  }
}
