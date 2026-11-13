export type QuickBillPaymentMode = "CASH" | "UPI" | "OTHER";
export const MAX_QUICK_BILL_AMOUNT = 99_999_999.99;

export interface QuickBillLineInput {
  productName: string;
  category: string;
  description?: string | null;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  gstPercentage: number;
  priceIncludesGst: boolean;
}

export interface CalculatedQuickBillLine extends QuickBillLineInput {
  taxableAmount: number;
  gstAmount: number;
  totalAmount: number;
  totalCost: number;
}

export interface QuickBillTotals {
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
  totalCost: number;
  grossProfit: number;
  profitMargin: number;
  items: CalculatedQuickBillLine[];
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateQuickBill(
  lines: QuickBillLineInput[],
): QuickBillTotals {
  const items = lines.map((line): CalculatedQuickBillLine => {
    const enteredLinePrice = roundMoney(line.sellingPrice * line.quantity);
    const taxableAmount = line.priceIncludesGst
      ? roundMoney(enteredLinePrice / (1 + line.gstPercentage / 100))
      : enteredLinePrice;
    const gstAmount = line.priceIncludesGst
      ? roundMoney(enteredLinePrice - taxableAmount)
      : roundMoney(taxableAmount * (line.gstPercentage / 100));

    return {
      ...line,
      taxableAmount,
      gstAmount,
      totalAmount: roundMoney(taxableAmount + gstAmount),
      totalCost: roundMoney(line.costPrice * line.quantity),
    };
  });

  const subtotal = roundMoney(
    items.reduce((sum, item) => sum + item.taxableAmount, 0),
  );
  const gstAmount = roundMoney(
    items.reduce((sum, item) => sum + item.gstAmount, 0),
  );
  const totalAmount = roundMoney(subtotal + gstAmount);
  const totalCost = roundMoney(
    items.reduce((sum, item) => sum + item.totalCost, 0),
  );
  const grossProfit = roundMoney(subtotal - totalCost);

  return {
    subtotal,
    gstAmount,
    totalAmount,
    totalCost,
    grossProfit,
    profitMargin: subtotal > 0 ? roundMoney((grossProfit / subtotal) * 100) : 0,
    items,
  };
}
