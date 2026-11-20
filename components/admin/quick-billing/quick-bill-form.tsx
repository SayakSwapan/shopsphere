"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  calculateQuickBill,
  MAX_QUICK_BILL_AMOUNT,
  type QuickBillLineInput,
} from "@/lib/quick-billing";
import { formatCurrency } from "@/lib/format";

interface FormLine {
  productName: string;
  category: string;
  description: string;
  quantity: string;
  costPrice: string;
  sellingPrice: string;
  gstPercentage: string;
  priceIncludesGst: boolean;
}

const emptyLine = (): FormLine => ({
  productName: "",
  category: "",
  description: "",
  quantity: "1",
  costPrice: "",
  sellingPrice: "",
  gstPercentage: "0",
  priceIncludesGst: true,
});

const inputClass =
  "h-11 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-amber-400";
const labelClass =
  "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400";

function numberOrZero(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export default function QuickBillForm() {
  const router = useRouter();
  const idempotencyKey = useRef<string | null>(null);
  const [lines, setLines] = useState<FormLine[]>([emptyLine()]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [paymentMode, setPaymentMode] = useState<"CASH" | "UPI" | "OTHER">(
    "CASH",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const totals = useMemo(() => {
    const validLines: QuickBillLineInput[] = lines.map((line) => ({
      ...line,
      quantity: Math.max(1, Math.trunc(numberOrZero(line.quantity))),
      costPrice: numberOrZero(line.costPrice),
      sellingPrice: numberOrZero(line.sellingPrice),
      gstPercentage: numberOrZero(line.gstPercentage),
    }));
    return calculateQuickBill(validLines);
  }, [lines]);

  function updateLine(index: number, patch: Partial<FormLine>) {
    setLines((current) =>
      current.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line,
      ),
    );
    setError("");
  }

  async function submitBill() {
    setSaving(true);
    setError("");
    idempotencyKey.current ??= crypto.randomUUID();

    try {
      const response = await fetch("/api/admin/quick-bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: idempotencyKey.current,
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          customerEmail: customerEmail.trim() || null,
          paymentMode,
          items: lines.map((line) => ({
            productName: line.productName.trim(),
            category: line.category.trim(),
            description: line.description.trim() || null,
            quantity: Number(line.quantity),
            costPrice: Number(line.costPrice),
            sellingPrice: Number(line.sellingPrice),
            gstPercentage: Number(line.gstPercentage),
            priceIncludesGst: line.priceIncludesGst,
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        const message = result.message || "Unable to save this invoice.";
        setError(message);
        toast.error(message);
        return;
      }

      toast.success(result.replayed ? "Invoice ready" : "Offline bill created");
      router.push(`/admin/offline-sales/quick-bills/${result.id}`);
    } catch {
      setError("Could not reach the server. Your bill details are still here.");
      toast.error("Could not reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 pb-24 xl:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/offline-sales/quick-bills"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 transition hover:text-white"
        >
          <ArrowLeft size={16} />
          Invoice history
        </Link>
        <p className="text-xs text-slate-500">
          Manual entries are not added to the online catalogue or inventory.
        </p>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="order-last min-w-0 space-y-5 xl:order-none">
          <section className="rounded-2xl border border-white/8 bg-[#111827] p-4 sm:p-6">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-white">Customer</h2>
              <p className="mt-1 text-sm text-slate-500">
                Optional for walk-in customers.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className={labelClass} htmlFor="customerName">
                  Customer name
                </label>
                <input
                  id="customerName"
                  className={inputClass}
                  maxLength={120}
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Walk-in customer"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="customerPhone">
                  Phone number
                </label>
                <input
                  id="customerPhone"
                  className={inputClass}
                  maxLength={30}
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  placeholder="Optional"
                  inputMode="tel"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="customerEmail">
                  Email address
                </label>
                <input
                  id="customerEmail"
                  type="email"
                  className={inputClass}
                  maxLength={254}
                  value={customerEmail}
                  onChange={(event) => setCustomerEmail(event.target.value)}
                  placeholder="customer@example.com"
                  autoComplete="email"
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  The invoice PDF will be sent here after the sale.
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-4">
            {lines.map((line, index) => (
              <article
                key={index}
                className="rounded-2xl border border-white/8 bg-[#111827] p-4 sm:p-6"
              >
                <div className="mb-5 flex items-center justify-between">
                  <div>
                    <h2 className="font-bold text-white">
                      Product {index + 1}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Item details are saved as a historical invoice snapshot.
                    </p>
                  </div>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setLines((current) =>
                          current.filter((_, lineIndex) => lineIndex !== index),
                        )
                      }
                      className="inline-flex h-9 items-center gap-2 rounded-lg border border-red-500/20 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/10"
                      aria-label={`Remove product ${index + 1}`}
                    >
                      <Trash2 size={14} />
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Product name</label>
                    <input
                      className={inputClass}
                      maxLength={160}
                      value={line.productName}
                      onChange={(event) =>
                        updateLine(index, { productName: event.target.value })
                      }
                      placeholder="e.g. Training jersey"
                      required
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Category</label>
                    <input
                      className={inputClass}
                      maxLength={120}
                      value={line.category}
                      onChange={(event) =>
                        updateLine(index, { category: event.target.value })
                      }
                      placeholder="e.g. Apparel"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Description (optional)</label>
                    <input
                      className={inputClass}
                      maxLength={1000}
                      value={line.description}
                      onChange={(event) =>
                        updateLine(index, { description: event.target.value })
                      }
                      placeholder="Size, colour, or other item details"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Quantity</label>
                    <input
                      className={inputClass}
                      type="number"
                      min="1"
                      max="10000"
                      step="1"
                      value={line.quantity}
                      onChange={(event) =>
                        updateLine(index, { quantity: event.target.value })
                      }
                      required
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Cost price (per unit)</label>
                    <input
                      className={inputClass}
                      type="number"
                      min="0"
                      max={MAX_QUICK_BILL_AMOUNT}
                      step="0.01"
                      value={line.costPrice}
                      onChange={(event) =>
                        updateLine(index, { costPrice: event.target.value })
                      }
                      placeholder="0.00"
                      required
                    />
                  </div>
                  <div>
                    <label className={labelClass}>
                      Customer selling price (per unit)
                    </label>
                    <input
                      className={inputClass}
                      type="number"
                      min="0.01"
                      max={MAX_QUICK_BILL_AMOUNT}
                      step="0.01"
                      value={line.sellingPrice}
                      onChange={(event) =>
                        updateLine(index, { sellingPrice: event.target.value })
                      }
                      placeholder="0.00"
                      required
                    />
                  </div>
                  <div>
                    <label className={labelClass}>GST percentage</label>
                    <input
                      className={inputClass}
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={line.gstPercentage}
                      onChange={(event) =>
                        updateLine(index, { gstPercentage: event.target.value })
                      }
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Selling price GST mode</label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {[
                        { value: true, label: "Price includes GST" },
                        { value: false, label: "Price excludes GST" },
                      ].map((choice) => (
                        <button
                          key={String(choice.value)}
                          type="button"
                          onClick={() =>
                            updateLine(index, {
                              priceIncludesGst: choice.value,
                            })
                          }
                          className={`min-h-11 rounded-xl border px-3 text-sm font-semibold transition ${
                            line.priceIncludesGst === choice.value
                              ? "border-amber-400/50 bg-amber-400/10 text-amber-200"
                              : "border-white/10 text-slate-400 hover:border-white/20"
                          }`}
                        >
                          {choice.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-white/6 pt-4 text-xs">
                  <span className="text-slate-500">
                    Taxable:{" "}
                    <strong className="text-slate-300">
                      {formatCurrency(totals.items[index]?.taxableAmount ?? 0)}
                    </strong>
                  </span>
                  <span className="text-slate-500">
                    GST:{" "}
                    <strong className="text-slate-300">
                      {formatCurrency(totals.items[index]?.gstAmount ?? 0)}
                    </strong>
                  </span>
                  <span className="text-slate-500">
                    Line total:{" "}
                    <strong className="text-white">
                      {formatCurrency(totals.items[index]?.totalAmount ?? 0)}
                    </strong>
                  </span>
                </div>
              </article>
            ))}

            <button
              type="button"
              onClick={() => setLines((current) => [...current, emptyLine()])}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 text-sm font-semibold text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              <Plus size={16} />
              Add another product
            </button>
          </section>
        </div>

        <aside className="order-first h-fit min-w-0 space-y-4 xl:sticky xl:top-5 xl:order-none">
          <section className="rounded-2xl border border-white/8 bg-[#111827] p-5 sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300">
                <Receipt size={19} />
              </span>
              <div>
                <h2 className="font-bold text-white">Bill summary</h2>
                <p className="text-xs text-slate-500">
                  {lines.length} line{lines.length === 1 ? "" : "s"}
                </p>
              </div>
            </div>

            <label className={labelClass} htmlFor="paymentMode">
              Payment mode
            </label>
            <select
              id="paymentMode"
              className={`${inputClass} mb-5`}
              value={paymentMode}
              onChange={(event) =>
                setPaymentMode(event.target.value as "CASH" | "UPI" | "OTHER")
              }
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="OTHER">Other</option>
            </select>

            <div className="space-y-3 border-t border-white/8 pt-4 text-sm">
              <div className="flex justify-between text-slate-400">
                <span>Subtotal (excl. GST)</span>
                <span>{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>GST collected</span>
                <span>{formatCurrency(totals.gstAmount)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Total cost</span>
                <span>{formatCurrency(totals.totalCost)}</span>
              </div>
              <div className="flex justify-between font-semibold text-emerald-300">
                <span>Gross profit</span>
                <span>{formatCurrency(totals.grossProfit)}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>Profit margin</span>
                <span>{totals.profitMargin.toFixed(2)}%</span>
              </div>
              <div className="flex items-end justify-between border-t border-white/8 pt-4">
                <span className="font-bold text-white">Amount to collect</span>
                <span className="text-xl font-black text-amber-300">
                  {formatCurrency(totals.totalAmount)}
                </span>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="mt-4 rounded-lg border border-red-500/20 bg-red-500/8 p-3 text-sm text-red-300"
              >
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={submitBill}
              disabled={saving || lines.length === 0}
              className="mt-5 hidden h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-black text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60 xl:inline-flex"
            >
              {saving ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <Receipt size={17} />
              )}
              {saving ? "Saving invoice..." : "Complete sale"}
            </button>
            <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-500">
              This completes a paid bill. GST is reported as a liability, not
              revenue or profit.
            </p>
          </section>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0A0F1E]/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-xl xl:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Amount to collect
            </p>
            <p className="truncate text-lg font-black text-amber-300">
              {formatCurrency(totals.totalAmount)}
            </p>
          </div>
          <button
            type="button"
            onClick={submitBill}
            disabled={saving || lines.length === 0}
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-black text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Receipt size={17} />
            )}
            {saving ? "Saving..." : "Complete sale"}
          </button>
        </div>
      </div>
    </div>
  );
}
