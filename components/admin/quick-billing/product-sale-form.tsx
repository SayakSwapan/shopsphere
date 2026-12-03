"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  calculateQuickBill,
  MAX_QUICK_BILL_AMOUNT,
  type QuickBillLineInput,
} from "@/lib/quick-billing";
import { formatCurrency } from "@/lib/format";

interface CatalogVariant {
  id: string;
  sku: string;
  stock: number;
  sizeName: string;
  genderName: string;
}

interface CatalogProduct {
  id: string;
  name: string;
  category: string;
  costPrice: number;
  gstPercentage: number;
  stock: number;
  variants: CatalogVariant[];
}

interface FormLine {
  key: string;
  source: "CATALOG" | "CUSTOM";
  product: CatalogProduct | null;
  variantId: string;
  productName: string;
  category: string;
  description: string;
  quantity: string;
  costPrice: string;
  sellingPrice: string;
  gstPercentage: string;
  applyGst: boolean;
  priceIncludesGst: boolean;
}

const emptyLine = (key = crypto.randomUUID()): FormLine => ({
  key,
  source: "CATALOG",
  product: null,
  variantId: "",
  productName: "",
  category: "",
  description: "",
  quantity: "1",
  costPrice: "",
  sellingPrice: "",
  gstPercentage: "0",
  applyGst: false,
  priceIncludesGst: false,
});

const inputClass =
  "h-11 w-full rounded-xl border border-white/10 bg-[#0B1220] px-3 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-amber-400";
const labelClass =
  "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400";

function createUuid() {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function numberOrZero(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export default function ProductSaleForm({
  purpose,
}: {
  purpose: "bulk" | "resale";
}) {
  const saleType = purpose === "resale" ? "resale" : "bulk sale";
  const idempotencyKey = useRef<string | null>(null);
  const [lines, setLines] = useState<FormLine[]>([emptyLine("first-line")]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [paymentMode, setPaymentMode] = useState<"CASH" | "UPI" | "OTHER">(
    "CASH",
  );
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productError, setProductError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingProducts(true);
      setProductError("");
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set("search", search.trim());
        const response = await fetch(`/api/admin/bulk-sales?${params}`, {
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Unable to load catalogue products.",
          );
        }
        setProducts(result.products);
      } catch (requestError) {
        if (controller.signal.aborted) return;
        const message =
          requestError instanceof Error
            ? requestError.message
            : "Unable to load catalogue products.";
        setProductError(message);
      } finally {
        if (!controller.signal.aborted) setLoadingProducts(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  const totals = useMemo(() => {
    const validLines: QuickBillLineInput[] = lines.map((line) => {
      const product = line.source === "CATALOG" ? line.product : null;
      return {
        productName: product?.name || line.productName,
        category: product?.category || line.category,
        description: line.description,
        quantity: Math.max(1, Math.trunc(numberOrZero(line.quantity))),
        costPrice:
          product?.costPrice ?? Math.max(0, numberOrZero(line.costPrice)),
        sellingPrice: Math.max(0, numberOrZero(line.sellingPrice)),
        gstPercentage: product
          ? line.applyGst
            ? product.gstPercentage
            : 0
          : Math.min(100, Math.max(0, numberOrZero(line.gstPercentage))),
        priceIncludesGst: line.priceIncludesGst,
      };
    });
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

  function switchSource(index: number, source: FormLine["source"]) {
    updateLine(index, {
      source,
      product: null,
      variantId: "",
      productName: "",
      category: "",
      description: "",
      costPrice: "",
      gstPercentage: "0",
      applyGst: false,
      priceIncludesGst: false,
    });
  }

  async function submitSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const invalidIndex = lines.findIndex((line) => {
      const quantity = Number(line.quantity);
      const sellingPrice = Number(line.sellingPrice);
      if (
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 10000 ||
        !Number.isFinite(sellingPrice) ||
        sellingPrice <= 0 ||
        sellingPrice > MAX_QUICK_BILL_AMOUNT
      ) {
        return true;
      }
      if (line.source === "CATALOG") {
        if (!line.product) return true;
        if (
          line.product.variants.length > 0 &&
          !line.product.variants.some(
            (variant) => variant.id === line.variantId,
          )
        ) {
          return true;
        }
        return false;
      }
      const costPrice = Number(line.costPrice);
      const gstPercentage = Number(line.gstPercentage);
      return (
        !line.productName.trim() ||
        !line.category.trim() ||
        !line.costPrice.trim() ||
        !Number.isFinite(costPrice) ||
        costPrice < 0 ||
        costPrice > MAX_QUICK_BILL_AMOUNT ||
        !Number.isFinite(gstPercentage) ||
        gstPercentage < 0 ||
        gstPercentage > 100
      );
    });

    if (invalidIndex !== -1) {
      const message = `Complete the product, quantity, cost, selling price, and tax details for item ${invalidIndex + 1}.`;
      setError(message);
      toast.error(message);
      return;
    }

    setSaving(true);
    setError("");

    try {
      idempotencyKey.current ??= createUuid();
      const response = await fetch("/api/admin/bulk-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: idempotencyKey.current,
          saleType: purpose === "resale" ? "RESALE" : "BULK_SALE",
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          customerEmail: customerEmail.trim() || null,
          paymentMode,
          items: lines.map((line) =>
            line.source === "CATALOG"
              ? {
                  source: line.source,
                  productId: line.product?.id,
                  variantId: line.variantId || null,
                  applyGst: line.applyGst,
                  quantity: Number(line.quantity),
                  sellingPrice: Number(line.sellingPrice),
                  priceIncludesGst: line.priceIncludesGst,
                  description: line.description.trim() || null,
                }
              : {
                  source: line.source,
                  productName: line.productName.trim(),
                  category: line.category.trim(),
                  description: line.description.trim() || null,
                  quantity: Number(line.quantity),
                  costPrice: Number(line.costPrice),
                  sellingPrice: Number(line.sellingPrice),
                  gstPercentage: Number(line.gstPercentage),
                  priceIncludesGst: line.priceIncludesGst,
                },
          ),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        const message = result.message || "Unable to save this bulk sale.";
        setError(message);
        toast.error(message);
        return;
      }

      toast.success(
        result.replayed
          ? "Invoice ready"
          : `${purpose === "resale" ? "Resale" : "Bulk sale"} recorded successfully`,
      );
      window.location.assign(`/admin/offline-sales/quick-bills/${result.id}`);
    } catch {
      setError("Could not reach the server. Your sale details are still here.");
      toast.error("Could not reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const selectedProducts = lines.flatMap((line) =>
    line.product ? [line.product] : [],
  );
  const productOptions = [
    ...new Map(
      [...products, ...selectedProducts].map((product) => [
        product.id,
        product,
      ]),
    ).values(),
  ];

  return (
    <form onSubmit={submitSale} className="space-y-5 pb-24 xl:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/offline-sales/quick-bills"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 transition hover:text-white"
        >
          <ArrowLeft size={16} />
          Invoice history
        </Link>
        <p className="text-xs text-slate-500">
          Catalogue stock changes only when the sale is successfully saved.
        </p>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="order-last min-w-0 space-y-5 xl:order-none">
          <section className="rounded-2xl border border-white/8 bg-[#111827] p-4 sm:p-6">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-white">Customer</h2>
              <p className="mt-1 text-sm text-slate-500">
                Customer details are optional for walk-in sales.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className={labelClass} htmlFor="bulkCustomerName">
                  Customer name
                </label>
                <input
                  id="bulkCustomerName"
                  className={inputClass}
                  maxLength={120}
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Walk-in customer"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="bulkCustomerPhone">
                  Phone number
                </label>
                <input
                  id="bulkCustomerPhone"
                  className={inputClass}
                  maxLength={30}
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  placeholder="Optional"
                  inputMode="tel"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="bulkCustomerEmail">
                  Email address
                </label>
                <input
                  id="bulkCustomerEmail"
                  type="email"
                  className={inputClass}
                  maxLength={254}
                  value={customerEmail}
                  onChange={(event) => setCustomerEmail(event.target.value)}
                  placeholder="customer@example.com"
                  autoComplete="email"
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  The invoice will be emailed after the sale.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-white/8 bg-[#111827] p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">Catalogue</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Catalogue costs are locked to the current product cost. This
                  {purpose === "resale" ? " resale" : " bulk sale"} uses its own
                  selling price, not the catalogue&apos;s last selling price.
                </p>
              </div>
              <div className="w-full sm:w-72">
                <label className={labelClass} htmlFor="catalogSearch">
                  Search catalogue
                </label>
                <input
                  id="catalogSearch"
                  className={inputClass}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search product name"
                  maxLength={120}
                />
              </div>
            </div>
            {productError && (
              <p
                role="alert"
                className="mb-4 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-200"
              >
                {productError}
              </p>
            )}

            <div className="space-y-4">
              {lines.map((line, index) => {
                const product = line.source === "CATALOG" ? line.product : null;
                const selectedVariant = product?.variants.find(
                  (variant) => variant.id === line.variantId,
                );
                const availableStock = selectedVariant?.stock ?? product?.stock;

                return (
                  <article
                    key={line.key}
                    className="rounded-xl border border-white/8 bg-[#0B1220]/70 p-4"
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-white">
                          Item {index + 1}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          Choose either a catalogue product or a custom item for
                          this line.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="inline-flex rounded-lg border border-white/10 p-1">
                          {(
                            [
                              ["CATALOG", "Catalogue"],
                              ["CUSTOM", "Custom item"],
                            ] as const
                          ).map(([source, label]) => (
                            <button
                              key={source}
                              type="button"
                              onClick={() => switchSource(index, source)}
                              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                                line.source === source
                                  ? "bg-amber-400 text-slate-950"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setLines((current) =>
                                current.filter(
                                  (_, lineIndex) => lineIndex !== index,
                                ),
                              )
                            }
                            className="inline-flex h-9 items-center gap-2 rounded-lg border border-red-500/20 px-3 text-xs font-semibold text-red-300 hover:bg-red-500/10"
                            aria-label={`Remove item ${index + 1}`}
                          >
                            <Trash2 size={14} />
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    {line.source === "CATALOG" ? (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            className={labelClass}
                            htmlFor={`catalogProduct-${line.key}`}
                          >
                            Catalogue product
                          </label>
                          <select
                            id={`catalogProduct-${line.key}`}
                            className={inputClass}
                            value={product?.id ?? ""}
                            onChange={(event) => {
                              const selected =
                                productOptions.find(
                                  (item) => item.id === event.target.value,
                                ) ?? null;
                              updateLine(index, {
                                product: selected,
                                variantId: "",
                                description: "",
                                applyGst: false,
                              });
                            }}
                          >
                            <option value="">
                              {loadingProducts
                                ? "Loading products..."
                                : "Select a product"}
                            </option>
                            {productOptions.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.name} — {option.category}
                              </option>
                            ))}
                          </select>
                        </div>
                        {product && product.variants.length > 0 && (
                          <div>
                            <label
                              className={labelClass}
                              htmlFor={`catalogVariant-${line.key}`}
                            >
                              Size / variant
                            </label>
                            <select
                              id={`catalogVariant-${line.key}`}
                              className={inputClass}
                              value={line.variantId}
                              onChange={(event) =>
                                updateLine(index, {
                                  variantId: event.target.value,
                                })
                              }
                            >
                              <option value="">Select a size / variant</option>
                              {product.variants.map((variant) => (
                                <option
                                  key={variant.id}
                                  value={variant.id}
                                  disabled={variant.stock <= 0}
                                >
                                  {variant.genderName} / {variant.sizeName}
                                  {variant.sku
                                    ? ` (${variant.sku})`
                                    : ""} — {variant.stock} available
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        {product && (
                          <>
                            <div>
                              <label className={labelClass}>Cost price</label>
                              <div className="flex h-11 items-center rounded-xl border border-white/10 bg-black/20 px-3 text-sm font-semibold text-slate-200">
                                {formatCurrency(product.costPrice)} per unit
                              </div>
                            </div>
                            <div>
                              <label className={labelClass}>
                                Available stock
                              </label>
                              <div className="flex h-11 items-center rounded-xl border border-white/10 bg-black/20 px-3 text-sm font-semibold text-slate-200">
                                {availableStock ?? product.stock} units
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            className={labelClass}
                            htmlFor={`customName-${line.key}`}
                          >
                            Product name
                          </label>
                          <input
                            id={`customName-${line.key}`}
                            className={inputClass}
                            maxLength={160}
                            value={line.productName}
                            onChange={(event) =>
                              updateLine(index, {
                                productName: event.target.value,
                              })
                            }
                            placeholder="Product not in the catalogue"
                          />
                        </div>
                        <div>
                          <label
                            className={labelClass}
                            htmlFor={`customCategory-${line.key}`}
                          >
                            Category
                          </label>
                          <input
                            id={`customCategory-${line.key}`}
                            className={inputClass}
                            maxLength={120}
                            value={line.category}
                            onChange={(event) =>
                              updateLine(index, {
                                category: event.target.value,
                              })
                            }
                            placeholder="e.g. Accessories"
                          />
                        </div>
                        <div>
                          <label
                            className={labelClass}
                            htmlFor={`customCost-${line.key}`}
                          >
                            Cost price per unit
                          </label>
                          <input
                            id={`customCost-${line.key}`}
                            className={inputClass}
                            type="number"
                            min="0"
                            max={MAX_QUICK_BILL_AMOUNT}
                            step="0.01"
                            value={line.costPrice}
                            onChange={(event) =>
                              updateLine(index, {
                                costPrice: event.target.value,
                              })
                            }
                            placeholder="0.00"
                          />
                        </div>
                        <div>
                          <label
                            className={labelClass}
                            htmlFor={`customGst-${line.key}`}
                          >
                            GST rate (0 for no GST)
                          </label>
                          <input
                            id={`customGst-${line.key}`}
                            className={inputClass}
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={line.gstPercentage}
                            onChange={(event) =>
                              updateLine(index, {
                                gstPercentage: event.target.value,
                              })
                            }
                          />
                        </div>
                      </div>
                    )}

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          className={labelClass}
                          htmlFor={`quantity-${line.key}`}
                        >
                          Quantity
                        </label>
                        <input
                          id={`quantity-${line.key}`}
                          className={inputClass}
                          type="number"
                          min="1"
                          max="10000"
                          step="1"
                          value={line.quantity}
                          onChange={(event) =>
                            updateLine(index, { quantity: event.target.value })
                          }
                        />
                      </div>
                      <div>
                        <label
                          className={labelClass}
                          htmlFor={`sellingPrice-${line.key}`}
                        >
                          {purpose === "resale"
                            ? "Resale selling price per unit"
                            : "Bulk selling price per unit"}
                        </label>
                        <input
                          id={`sellingPrice-${line.key}`}
                          className={inputClass}
                          type="number"
                          min="0.01"
                          max={MAX_QUICK_BILL_AMOUNT}
                          step="0.01"
                          value={line.sellingPrice}
                          onChange={(event) =>
                            updateLine(index, {
                              sellingPrice: event.target.value,
                            })
                          }
                          placeholder="Enter this sale's price"
                        />
                      </div>
                      {line.source === "CATALOG" && product && (
                        <label className="flex min-h-11 items-center gap-3 rounded-xl border border-white/10 px-3 text-sm text-slate-300 sm:col-span-2">
                          <input
                            type="checkbox"
                            checked={line.applyGst}
                            onChange={(event) =>
                              updateLine(index, {
                                applyGst: event.target.checked,
                              })
                            }
                            className="size-4 accent-amber-400"
                          />
                          Apply catalogue GST rate ({product.gstPercentage}%)
                        </label>
                      )}
                      <div className="sm:col-span-2">
                        <label
                          className={labelClass}
                          htmlFor={`description-${line.key}`}
                        >
                          Item details (optional)
                        </label>
                        <input
                          id={`description-${line.key}`}
                          className={inputClass}
                          maxLength={1000}
                          value={line.description}
                          onChange={(event) =>
                            updateLine(index, {
                              description: event.target.value,
                            })
                          }
                          placeholder="Size, colour, or other details"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <span className={labelClass}>
                          Selling price GST mode
                        </span>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {[
                            { value: true, label: "Price includes GST" },
                            { value: false, label: "Add GST to price" },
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
                          {formatCurrency(
                            totals.items[index]?.taxableAmount ?? 0,
                          )}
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
                          {formatCurrency(
                            totals.items[index]?.totalAmount ?? 0,
                          )}
                        </strong>
                      </span>
                    </div>
                  </article>
                );
              })}

              <button
                type="button"
                onClick={() => setLines((current) => [...current, emptyLine()])}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 text-sm font-semibold text-slate-300 transition hover:border-amber-400/50 hover:text-amber-200"
              >
                <Plus size={16} />
                Add another item
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-white/8 bg-[#111827] p-4 sm:p-6">
            <h2 className="mb-4 text-lg font-bold text-white">
              Payment method
            </h2>
            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  ["CASH", "Cash"],
                  ["UPI", "UPI"],
                  ["OTHER", "Other"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPaymentMode(mode)}
                  className={`min-h-11 rounded-xl border px-3 text-sm font-semibold transition ${
                    paymentMode === mode
                      ? "border-amber-400/50 bg-amber-400/10 text-amber-200"
                      : "border-white/10 text-slate-400 hover:border-white/20"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>
        </div>

        <aside className="h-fit rounded-2xl border border-amber-400/20 bg-[#111827] p-5 xl:sticky xl:top-24">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300">
              <Receipt size={19} />
            </span>
            <div>
              <h2 className="font-bold text-white">Sale summary</h2>
              <p className="text-xs text-slate-500">
                Calculated from line items
              </p>
            </div>
          </div>
          <div className="space-y-3 text-sm">
            <SummaryRow label="Taxable subtotal" value={totals.subtotal} />
            <SummaryRow label="GST" value={totals.gstAmount} />
            <SummaryRow label="Total cost" value={totals.totalCost} />
            <SummaryRow label="Gross profit" value={totals.grossProfit} />
            <div className="border-t border-white/10 pt-4">
              <SummaryRow
                label="Customer total"
                value={totals.totalAmount}
                strong
              />
            </div>
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">
            Catalogue stock is deducted only after the invoice is saved.
            Catalogue cost is read from the product record; custom-item cost is
            entered manually.
          </p>
          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-200"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={saving || loadingProducts}
            className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? <Loader2 size={17} className="animate-spin" /> : null}
            {saving ? "Recording sale..." : `Record ${saleType}`}
          </button>
        </aside>
      </div>
    </form>
  );
}

function SummaryRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 ${
        strong ? "text-base font-bold text-white" : "text-slate-400"
      }`}
    >
      <span>{label}</span>
      <span className={strong ? "text-amber-200" : "text-slate-200"}>
        {formatCurrency(value)}
      </span>
    </div>
  );
}
