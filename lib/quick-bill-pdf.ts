import { promises as fs } from "fs";
import path from "path";
import autoTable from "jspdf-autotable";
import { jsPDF } from "jspdf";
import type { InvoiceBusiness } from "@/lib/site-settings";

export interface QuickBillPdfInput {
  business: InvoiceBusiness;
  invoiceNumber: string;
  createdAt: Date;
  customerName: string | null;
  customerPhone: string | null;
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

const money = (value: number) =>
  `INR ${value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export async function buildQuickBillPdf(
  input: QuickBillPdfInput,
): Promise<Buffer> {
  const doc = new jsPDF({ format: "a4", unit: "mm", compress: true });
  const fontsDir = path.join(process.cwd(), "public", "fonts");
  const [regular, bold] = await Promise.all([
    fs.readFile(path.join(fontsDir, "NotoSans-Regular.ttf")),
    fs.readFile(path.join(fontsDir, "NotoSans-Bold.ttf")),
  ]);
  doc.addFileToVFS("NotoSans-Regular.ttf", regular.toString("base64"));
  doc.addFileToVFS("NotoSans-Bold.ttf", bold.toString("base64"));
  doc.addFont("NotoSans-Regular.ttf", "Noto Sans", "normal");
  doc.addFont("NotoSans-Bold.ttf", "Noto Sans", "bold");

  doc.setFont("Noto Sans", "bold");
  doc.setFontSize(18);
  doc.text(input.business.name, 14, 18);
  doc.setFontSize(10);
  doc.setFont("Noto Sans", "normal");
  if (input.business.legalName) doc.text(input.business.legalName, 14, 24);
  const businessY = input.business.legalName ? 30 : 24;
  if (input.business.address) {
    doc.text(input.business.address, 14, businessY, { maxWidth: 105 });
  }
  if (input.business.gstin) {
    doc.text(`GSTIN: ${input.business.gstin}`, 14, businessY + 6);
  }

  doc.setFont("Noto Sans", "bold");
  doc.setFontSize(15);
  doc.text("TAX INVOICE", 196, 18, { align: "right" });
  doc.setFont("Noto Sans", "normal");
  doc.setFontSize(9);
  doc.text(`Invoice: ${input.invoiceNumber}`, 196, 25, { align: "right" });
  doc.text(`Date: ${input.createdAt.toLocaleString("en-IN")}`, 196, 31, {
    align: "right",
  });
  doc.text(`Payment: ${input.paymentMode}`, 196, 37, { align: "right" });

  doc.setDrawColor(220, 226, 234);
  doc.line(14, 44, 196, 44);
  doc.setFont("Noto Sans", "bold");
  doc.text("Billed to", 14, 52);
  doc.setFont("Noto Sans", "normal");
  doc.text(input.customerName || "Walk-in customer", 14, 58);
  if (input.customerPhone) doc.text(input.customerPhone, 14, 64);

  autoTable(doc, {
    startY: 72,
    margin: { left: 14, right: 14 },
    head: [["#", "Product", "Qty", "Unit price", "Taxable", "GST", "Amount"]],
    body: input.items.map((item, index) => [
      String(index + 1),
      `${item.productName}\n${item.category}`,
      String(item.quantity),
      `${money(item.sellingPrice)} ${item.priceIncludesGst ? "(incl.)" : "(excl.)"}`,
      money(item.taxableAmount),
      `${money(item.gstAmount)} (${item.gstPercentage}%)`,
      money(item.totalAmount),
    ]),
    theme: "grid",
    styles: { font: "Noto Sans", fontSize: 7.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    columnStyles: {
      0: { cellWidth: 8, halign: "center" },
      2: { cellWidth: 12, halign: "center" },
      3: { cellWidth: 29, halign: "right" },
      4: { cellWidth: 25, halign: "right" },
      5: { cellWidth: 27, halign: "right" },
      6: { cellWidth: 28, halign: "right" },
    },
  });

  const endY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? 82;
  let totalsY = endY + 10;
  if (totalsY > 265) {
    doc.addPage();
    totalsY = 24;
  }
  doc.setFont("Noto Sans", "normal");
  doc.setFontSize(10);
  doc.text("Taxable subtotal", 135, totalsY);
  doc.text(money(input.subtotal), 196, totalsY, { align: "right" });
  doc.text("GST collected", 135, totalsY + 7);
  doc.text(money(input.gstAmount), 196, totalsY + 7, { align: "right" });
  doc.setFont("Noto Sans", "bold");
  doc.setFontSize(13);
  doc.text("Amount paid", 135, totalsY + 17);
  doc.text(money(input.totalAmount), 196, totalsY + 17, { align: "right" });

  return Buffer.from(doc.output("arraybuffer"));
}
