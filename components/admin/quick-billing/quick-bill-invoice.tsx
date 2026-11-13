"use client";

import Link from "next/link";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { formatCurrency } from "@/lib/format";

interface QuickBillInvoiceData {
  id: string;
  business: {
    name: string;
    legalName: string | null;
    gstin: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
  };
  invoiceNumber: string;
  customerName: string | null;
  customerPhone: string | null;
  paymentMode: "CASH" | "UPI" | "OTHER";
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
  totalCost: number;
  grossProfit: number;
  profitMargin: number;
  createdAt: string;
  items: {
    id: string;
    productName: string;
    category: string;
    description: string | null;
    quantity: number;
    costPrice: number;
    sellingPrice: number;
    gstPercentage: number;
    priceIncludesGst: boolean;
    taxableAmount: number;
    gstAmount: number;
    totalAmount: number;
  }[];
}

const paymentLabels = { CASH: "Cash", UPI: "UPI", OTHER: "Other" };

export default function QuickBillInvoice({
  bill,
}: {
  bill: QuickBillInvoiceData;
}) {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/admin/offline-sales/quick-bills"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft size={16} />
          Invoice history
        </Link>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-4 text-sm font-semibold text-slate-200 hover:bg-white/5"
          >
            <Printer size={16} />
            Print
          </button>
          <a
            href={`/api/admin/quick-bills/${bill.id}/invoice`}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-bold text-slate-950 hover:bg-amber-300"
          >
            <Download size={16} />
            Download PDF
          </a>
        </div>
      </div>

      <article className="invoice-print rounded-2xl border border-white/8 bg-white p-5 text-slate-900 shadow-xl sm:p-10 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-5 border-b border-slate-200 pb-6">
          <div>
            <p className="font-bold">{bill.business.name}</p>
            {bill.business.legalName && (
              <p className="text-sm text-slate-500">
                {bill.business.legalName}
              </p>
            )}
            {bill.business.address && (
              <p className="mt-1 max-w-md text-xs text-slate-500">
                {bill.business.address}
              </p>
            )}
            {bill.business.gstin && (
              <p className="mt-1 text-xs text-slate-500">
                GSTIN: {bill.business.gstin}
              </p>
            )}
            <p className="mt-4 text-xs font-black uppercase tracking-[0.2em] text-amber-700">
              Tax Invoice
            </p>
            <h1 className="mt-2 text-2xl font-black">{bill.invoiceNumber}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {new Date(bill.createdAt).toLocaleString("en-IN")}
            </p>
          </div>
          <div className="text-sm sm:text-right">
            <p className="font-bold">Offline sale</p>
            <p className="mt-1 text-slate-500">
              Payment: {paymentLabels[bill.paymentMode]}
            </p>
            {bill.customerName && (
              <p className="mt-3 font-semibold">{bill.customerName}</p>
            )}
            {bill.customerPhone && (
              <p className="text-slate-500">{bill.customerPhone}</p>
            )}
          </div>
        </header>

        <div className="mt-6 space-y-3 md:hidden print:hidden">
          {bill.items.map((item) => (
            <section
              key={item.id}
              className="rounded-xl border border-slate-200 p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words font-bold">{item.productName}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.category}
                    {item.description ? ` · ${item.description}` : ""}
                  </p>
                </div>
                <p className="shrink-0 text-right font-bold">
                  {formatCurrency(item.totalAmount)}
                </p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-200 pt-3 text-xs">
                <p>
                  <span className="text-slate-500">Qty </span>
                  <span>{item.quantity}</span>
                </p>
                <p className="text-right">
                  <span className="text-slate-500">Unit </span>
                  <span>{formatCurrency(item.sellingPrice)}</span>
                  <span className="ml-1 text-slate-400">
                    {item.priceIncludesGst ? "incl." : "excl."}
                  </span>
                </p>
                <p>
                  <span className="text-slate-500">Taxable </span>
                  <span>{formatCurrency(item.taxableAmount)}</span>
                </p>
                <p className="text-right">
                  <span className="text-slate-500">
                    GST ({item.gstPercentage}%){" "}
                  </span>
                  <span>{formatCurrency(item.gstAmount)}</span>
                </p>
              </div>
            </section>
          ))}
        </div>

        <div className="mt-6 hidden overflow-x-auto md:block print:block">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-3 pr-3">Product</th>
                <th className="py-3 pr-3">Qty</th>
                <th className="py-3 pr-3">Unit price</th>
                <th className="py-3 pr-3 text-right">Taxable</th>
                <th className="py-3 pr-3 text-right">GST</th>
                <th className="py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bill.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-4 pr-3">
                    <p className="font-bold">{item.productName}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {item.category}
                      {item.description ? ` · ${item.description}` : ""}
                    </p>
                  </td>
                  <td className="py-4 pr-3">{item.quantity}</td>
                  <td className="py-4 pr-3">
                    {formatCurrency(item.sellingPrice)}
                    <span className="ml-1 text-xs text-slate-400">
                      {item.priceIncludesGst ? "incl." : "excl."}
                    </span>
                  </td>
                  <td className="py-4 pr-3 text-right">
                    {formatCurrency(item.taxableAmount)}
                  </td>
                  <td className="py-4 pr-3 text-right">
                    <span className="block">
                      {formatCurrency(item.gstAmount)}
                    </span>
                    <span className="text-xs text-slate-400">
                      {item.gstPercentage}%
                    </span>
                  </td>
                  <td className="py-4 text-right font-semibold">
                    {formatCurrency(item.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="ml-auto mt-6 w-full max-w-sm space-y-3 border-t border-slate-200 pt-5 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal (excluding GST)</span>
            <span>{formatCurrency(bill.subtotal)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>GST collected</span>
            <span>{formatCurrency(bill.gstAmount)}</span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-4 text-lg font-black">
            <span>Total paid</span>
            <span>{formatCurrency(bill.totalAmount)}</span>
          </div>
        </div>

        <footer className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-400">
          This invoice is a record of the offline sale. GST is shown separately
          and is not included in taxable revenue or profit.
        </footer>
      </article>
      <section className="grid gap-3 sm:grid-cols-3 print:hidden">
        {[
          ["Total cost", bill.totalCost, "text-orange-300"],
          ["Gross profit", bill.grossProfit, "text-emerald-300"],
          [
            "Profit margin",
            `${bill.profitMargin.toFixed(2)}%`,
            "text-amber-300",
          ],
        ].map(([label, value, color]) => (
          <div
            key={String(label)}
            className="rounded-xl border border-white/8 bg-[#111827] p-4"
          >
            <p className="text-xs uppercase tracking-wide text-slate-500">
              {label}
            </p>
            <p className={`mt-2 text-lg font-black ${color}`}>
              {typeof value === "number" ? formatCurrency(value) : value}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}

export type { QuickBillInvoiceData };
