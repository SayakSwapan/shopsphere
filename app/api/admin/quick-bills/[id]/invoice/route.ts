import { getAdminSession } from "@/lib/admin-auth";
import { buildQuickBillPdf } from "@/lib/quick-bill-pdf";
import { getInvoiceBusiness, getSiteSettings } from "@/lib/site-settings";
import { prisma } from "@/lib/prisma";
import { sendQuickBillInvoiceEmail } from "@/lib/email/quick-bill-invoice-email";
import { NextResponse } from "next/server";

interface Context {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, { params }: Context) {
  const session = await getAdminSession();
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 },
    );
  }

  try {
    const { id } = await params;
    const body = (await request.json()) as {
      action?: string;
      email?: string;
    };

    if (body.action === "update-email") {
      const email = body.email?.trim().toLowerCase() ?? "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        return NextResponse.json(
          { success: false, message: "Enter a valid customer email address." },
          { status: 400 },
        );
      }
      const updated = await prisma.quickBill.updateMany({
        where: { id },
        data: { customerEmail: email },
      });
      if (updated.count === 0) {
        return NextResponse.json(
          { success: false, message: "Quick bill invoice not found." },
          { status: 404 },
        );
      }
      return NextResponse.json({ success: true, email });
    }

    if (body.action === "resend-invoice") {
      const bill = await prisma.quickBill.findUnique({
        where: { id },
        select: { customerEmail: true },
      });
      if (!bill) {
        return NextResponse.json(
          { success: false, message: "Quick bill invoice not found." },
          { status: 404 },
        );
      }
      const email = bill.customerEmail?.trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json(
          {
            success: false,
            message: "Save a valid customer email before resending.",
          },
          { status: 400 },
        );
      }
      const result = await sendQuickBillInvoiceEmail(id);
      if (!result.sent) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Invoice email could not be sent. Check the mail settings and try again.",
          },
          { status: 500 },
        );
      }
      return NextResponse.json({ success: true, email });
    }

    return NextResponse.json(
      { success: false, message: "Invalid action." },
      { status: 400 },
    );
  } catch (error) {
    console.error("QUICK BILL INVOICE ACTION ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Unable to process the invoice action." },
      { status: 500 },
    );
  }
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
      customerEmail: bill.customerEmail,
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
