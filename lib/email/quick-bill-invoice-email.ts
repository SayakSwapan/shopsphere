import { prisma } from "@/lib/prisma";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  escapeEmailHtml,
  sendTemplatedEmail,
  buildLogoBlock,
  type EmailAttachment,
} from "@/lib/email-service";
import { buildQuickBillPdf } from "@/lib/quick-bill-pdf";
import {
  getInvoiceBusiness,
  getInvoiceLogo,
  getSiteSettings,
} from "@/lib/site-settings";

export interface SendQuickBillInvoiceEmailResult {
  sent: boolean;
  reason?: "not-found" | "no-email" | "send-failed";
}

export async function sendQuickBillInvoiceEmail(
  billId: string,
): Promise<SendQuickBillInvoiceEmailResult> {
  const bill = await prisma.quickBill.findUnique({
    where: { id: billId },
    include: { items: { orderBy: { createdAt: "asc" } } },
  });
  if (!bill) return { sent: false, reason: "not-found" };

  const email = bill.customerEmail?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { sent: false, reason: "no-email" };
  }

  const settings = await getSiteSettings();
  const business = getInvoiceBusiness(settings);
  const storeName = business.name || "Store";
  const tagline =
    settings.footer_tagline?.trim() || "Premium Fashion & Lifestyle";
  const logoBlock = buildLogoBlock(
    getInvoiceLogo(settings),
    storeName,
    tagline,
  );
  const paymentLabel =
    bill.paymentMode === "CASH"
      ? "Cash"
      : bill.paymentMode === "UPI"
        ? "UPI"
        : "Other";
  const saleTypeLabel =
    bill.saleType === "RESALE"
      ? "Resale"
      : bill.saleType === "BULK_SALE"
        ? "Bulk product sale"
        : "Quick bill";

  const itemRows = bill.items
    .map(
      (item, index) => `<tr>
        <td style="padding:10px 12px;border-bottom:1px solid #EDF0F5;color:#6B7280;font-size:13px;">${index + 1}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #EDF0F5;">
          <div style="color:#111827;font-size:14px;font-weight:bold;">${escapeEmailHtml(item.productName)}</div>
          <div style="color:#6B7280;font-size:12px;">${escapeEmailHtml(item.category)}</div>
        </td>
        <td align="center" style="padding:10px 12px;border-bottom:1px solid #EDF0F5;font-size:13px;">${item.quantity}</td>
        <td align="right" style="padding:10px 12px;border-bottom:1px solid #EDF0F5;font-size:13px;font-weight:bold;">${formatCurrency(Number(item.totalAmount))}</td>
      </tr>`,
    )
    .join("");

  const itemsTable = `<table width="100%" cellpadding="0" cellspacing="0" border="0">
    <thead><tr>
      <th align="left" style="padding:8px 12px;color:#9AA4B2;font-size:11px;text-transform:uppercase;">#</th>
      <th align="left" style="padding:8px 12px;color:#9AA4B2;font-size:11px;text-transform:uppercase;">Item</th>
      <th align="center" style="padding:8px 12px;color:#9AA4B2;font-size:11px;text-transform:uppercase;">Qty</th>
      <th align="right" style="padding:8px 12px;color:#9AA4B2;font-size:11px;text-transform:uppercase;">Amount</th>
    </tr></thead>
    <tbody>${itemRows}</tbody>
  </table>`;

  const fallbackBody = `<div style="background:#F2F4F8;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin:0 auto;">
      <tr><td style="background:#F59E0B;height:6px;font-size:0;">&nbsp;</td></tr>
      <tr><td style="background:#FFFFFF;padding:32px;border:1px solid #E5E9F0;border-radius:0 0 16px 16px;">
        ${logoBlock}
        <p style="color:#B45309;font-size:11px;text-transform:uppercase;letter-spacing:2px;margin:24px 0 8px;">${escapeEmailHtml(saleTypeLabel)} Invoice</p>
        <h2 style="color:#111827;font-size:22px;margin:0 0 8px;">Hello, ${escapeEmailHtml(bill.customerName || "Customer")}</h2>
        <p style="color:#4B5563;font-size:14px;line-height:1.7;">Thank you for your purchase at ${escapeEmailHtml(storeName)}. Please find your invoice attached.</p>
        <p style="color:#111827;font-size:14px;"><strong>Invoice:</strong> #${escapeEmailHtml(bill.invoiceNumber)}<br/><strong>Date:</strong> ${escapeEmailHtml(formatDate(bill.createdAt))}<br/><strong>Payment:</strong> ${escapeEmailHtml(paymentLabel)}</p>
        ${itemsTable}
        <table width="100%" style="margin-top:16px;"><tr><td style="padding:10px 0;color:#6B7280;">Subtotal</td><td align="right" style="font-weight:bold;">${formatCurrency(Number(bill.subtotal))}</td></tr><tr><td style="padding:10px 0;color:#6B7280;">GST</td><td align="right" style="font-weight:bold;">${formatCurrency(Number(bill.gstAmount))}</td></tr><tr><td style="padding:10px 0;font-size:16px;font-weight:bold;">Total Paid</td><td align="right" style="color:#B45309;font-size:18px;font-weight:bold;">${formatCurrency(Number(bill.totalAmount))}</td></tr></table>
      </td></tr>
    </table>
  </div>`;

  let attachments: EmailAttachment[] | undefined;
  try {
    const pdf = await buildQuickBillPdf({
      business,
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
    attachments = [
      {
        filename: `Invoice-${bill.invoiceNumber}.pdf`,
        content: pdf,
        contentType: "application/pdf",
      },
    ];
  } catch (error) {
    console.error("Quick bill invoice PDF generation failed:", error);
  }

  const sent = await sendTemplatedEmail({
    to: email,
    templateKey: "offline_invoice",
    placeholders: {
      customerName: escapeEmailHtml(bill.customerName || "Customer"),
      orderNumber: escapeEmailHtml(bill.invoiceNumber),
      orderDate: escapeEmailHtml(formatDate(bill.createdAt)),
      paymentMethod: escapeEmailHtml(paymentLabel),
      saleType: escapeEmailHtml(saleTypeLabel),
      total: formatCurrency(Number(bill.totalAmount)),
      subtotal: formatCurrency(Number(bill.subtotal)),
      gst: formatCurrency(Number(bill.gstAmount)),
      customerEmail: escapeEmailHtml(email),
      logoBlock,
      itemsTable,
    },
    fallbackSubject: "Invoice #{{orderNumber}} - {{siteName}}",
    fallbackBody,
    attachments,
  });

  return { sent, reason: sent ? undefined : "send-failed" };
}
