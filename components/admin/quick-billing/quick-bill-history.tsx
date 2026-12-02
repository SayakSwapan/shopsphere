"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, FileText, Loader2, Search } from "lucide-react";
import { formatCurrency } from "@/lib/format";

interface QuickBillRow {
  id: string;
  invoiceNumber: string;
  saleType: "QUICK_BILL" | "BULK_SALE" | "RESALE";
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  paymentMode: "CASH" | "UPI" | "OTHER";
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
  grossProfit: number;
  createdAt: string;
  _count: { items: number };
}

const paymentLabels = { CASH: "Cash", UPI: "UPI", OTHER: "Other" };
const saleTypeLabels = {
  QUICK_BILL: "Quick bill",
  BULK_SALE: "Bulk sale",
  RESALE: "Resale",
};
const inputClass =
  "h-11 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-sm text-white outline-none focus:border-amber-400";

export default function QuickBillHistory() {
  const [bills, setBills] = useState<QuickBillRow[]>([]);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [saleType, setSaleType] = useState("");
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const [error, setError] = useState("");

  const params = new URLSearchParams();
  if (search.trim()) params.set("search", search.trim());
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (paymentMode) params.set("paymentMode", paymentMode);
  if (saleType) params.set("saleType", saleType);
  const query = params.toString();
  const loading = loadedQuery !== query;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/quick-bills?${query}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to load invoices.");
        }
        setBills(result.data);
        setError("");
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          cause instanceof Error ? cause.message : "Unable to load invoices.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedQuery(query);
      });

    return () => controller.abort();
  }, [query]);

  return (
    <div className="space-y-5">
      <section className="grid gap-3 rounded-2xl border border-white/8 bg-[#111827] p-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="relative">
          <span className="sr-only">Search invoices</span>
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            className={`${inputClass} pl-9`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search invoice, customer, phone, email"
          />
        </label>
        <label className="relative">
          <span className="sr-only">From date</span>
          <CalendarDays
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            className={`${inputClass} pl-9`}
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label>
          <span className="sr-only">To date</span>
          <input
            className={inputClass}
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <label>
          <span className="sr-only">Payment mode</span>
          <select
            className={inputClass}
            value={paymentMode}
            onChange={(event) => setPaymentMode(event.target.value)}
          >
            <option value="">All payment modes</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="OTHER">Other</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Sale type</span>
          <select
            className={inputClass}
            value={saleType}
            onChange={(event) => setSaleType(event.target.value)}
          >
            <option value="">All sale types</option>
            <option value="QUICK_BILL">Quick bill</option>
            <option value="BULK_SALE">Bulk sale</option>
            <option value="RESALE">Resale</option>
          </select>
        </label>
      </section>

      {loading ? (
        <div className="flex items-center justify-center gap-3 rounded-2xl border border-white/8 bg-[#111827] py-20 text-slate-400">
          <Loader2 size={19} className="animate-spin" />
          Loading invoices...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center text-sm text-red-300"
        >
          {error}
        </div>
      ) : bills.length === 0 ? (
        <div className="rounded-2xl border border-white/8 bg-[#111827] px-5 py-16 text-center">
          <FileText className="mx-auto text-slate-600" size={30} />
          <h2 className="mt-4 font-bold text-white">No invoices found</h2>
          <p className="mt-1 text-sm text-slate-500">
            Adjust your filters or create a new quick bill.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {bills.map((bill) => (
              <article
                key={bill.id}
                className="rounded-2xl border border-white/8 bg-[#111827] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/offline-sales/quick-bills/${bill.id}`}
                      className="break-all font-bold text-amber-300 hover:text-amber-200"
                    >
                      {bill.invoiceNumber}
                    </Link>
                    <p className="mt-1 text-xs text-amber-200">
                      {saleTypeLabels[bill.saleType]}
                    </p>
                    <p className="mt-1 truncate font-medium text-white">
                      {bill.customerName || "Walk-in customer"}
                    </p>
                    {bill.customerPhone && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        {bill.customerPhone}
                      </p>
                    )}
                  </div>
                  <p className="shrink-0 text-right font-bold text-white">
                    {formatCurrency(bill.totalAmount)}
                  </p>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-white/8 pt-3 text-xs">
                  <div>
                    <p className="text-slate-500">Date</p>
                    <p className="mt-0.5 text-slate-300">
                      {new Date(bill.createdAt).toLocaleString("en-IN")}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Payment · Items</p>
                    <p className="mt-0.5 text-slate-300">
                      {paymentLabels[bill.paymentMode]} · {bill._count.items}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">GST</p>
                    <p className="mt-0.5 text-slate-300">
                      {formatCurrency(bill.gstAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Gross profit</p>
                    <p className="mt-0.5 text-emerald-300">
                      {formatCurrency(bill.grossProfit)}
                    </p>
                  </div>
                </div>
              </article>
            ))}
            {bills.length === 300 && (
              <p className="rounded-xl border border-white/8 bg-[#111827] px-4 py-3 text-xs text-slate-500">
                Showing the latest 300 matching invoices. Narrow the date range
                to find older bills.
              </p>
            )}
          </div>

          <div className="hidden overflow-hidden rounded-2xl border border-white/8 bg-[#111827] md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-b border-white/8 bg-white/2 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-4">Invoice</th>
                    <th className="px-5 py-4">Type</th>
                    <th className="px-5 py-4">Customer</th>
                    <th className="px-5 py-4">Date</th>
                    <th className="px-5 py-4">Items</th>
                    <th className="px-5 py-4">Payment</th>
                    <th className="px-5 py-4 text-right">GST</th>
                    <th className="px-5 py-4 text-right">Profit</th>
                    <th className="px-5 py-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {bills.map((bill) => (
                    <tr key={bill.id} className="transition hover:bg-white/3">
                      <td className="px-5 py-4">
                        <Link
                          href={`/admin/offline-sales/quick-bills/${bill.id}`}
                          className="font-bold text-amber-300 hover:text-amber-200"
                        >
                          {bill.invoiceNumber}
                        </Link>
                      </td>
                      <td className="px-5 py-4 text-amber-200">
                        {saleTypeLabels[bill.saleType]}
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-medium text-white">
                          {bill.customerName || "Walk-in customer"}
                        </p>
                        {bill.customerPhone && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {bill.customerPhone}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4 text-slate-400">
                        {new Date(bill.createdAt).toLocaleString("en-IN")}
                      </td>
                      <td className="px-5 py-4 text-slate-400">
                        {bill._count.items}
                      </td>
                      <td className="px-5 py-4 text-slate-300">
                        {paymentLabels[bill.paymentMode]}
                      </td>
                      <td className="px-5 py-4 text-right text-slate-300">
                        {formatCurrency(bill.gstAmount)}
                      </td>
                      <td className="px-5 py-4 text-right text-emerald-300">
                        {formatCurrency(bill.grossProfit)}
                      </td>
                      <td className="px-5 py-4 text-right font-bold text-white">
                        {formatCurrency(bill.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {bills.length === 300 && (
              <p className="border-t border-white/8 px-5 py-3 text-xs text-slate-500">
                Showing the latest 300 matching invoices. Narrow the date range
                to find older bills.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
