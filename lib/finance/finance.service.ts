import { prisma } from "@/lib/prisma";
import {
  calculateProfit,
  buildMonthlyProfit,
  MonthlyProfit,
} from "./profit.service";
import { calculateGSTCollected } from "./gst.service";
import { calculateInventoryValue } from "./inventory-finance.service";
import { aggregateSettlements, SettlementSummary } from "./settlement.service";
import { buildCashFlow, CashFlowSummary } from "./cash-flow.service";
import {
  groupExpensesByCategory,
  ExpenseCategoryBreakdown,
} from "./expense.service";
import { getCompletedRefundMap, refundForOrder } from "./refund.service";
import {
  getExchangeCashEntries,
  getExchangeFinancialAdjustments,
} from "./exchange.service";

export type PeriodType =
  "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "custom";

export interface PeriodConfig {
  startDate: Date;
  endDate?: Date;
  type: PeriodType;
}

export interface ChannelSplit {
  revenue: number;
  orders: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  transactionFees: number;
  gatewayCharges: number;
  netProfit: number;
  refunds: number;
}

export interface FinanceSummary {
  period: string;
  totalRevenue: number;
  totalOrders: number;
  totalCOGS: number;
  grossProfit: number;
  grossMargin: number;
  totalExpenses: number;
  totalTransactionFees: number;
  totalGatewayCharges: number;
  netProfit: number;
  netMargin: number;
  totalInvestment: number;
  totalGST: number;
  refunds: number;
  expensesByCategory: ExpenseCategoryBreakdown[];
  monthlyData: MonthlyProfit[];
  settlementSummary: SettlementSummary | null;
  cashFlow: CashFlowSummary | null;
  offlinePaymentBreakdown: { cash: number; upi: number; other: number };
  online: ChannelSplit;
  offline: ChannelSplit;
}

function resolvePeriod(type: PeriodType): PeriodConfig {
  const now = new Date();

  switch (type) {
    case "daily": {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      return { startDate: start, type };
    }
    case "weekly": {
      const start = new Date(now);
      start.setDate(now.getDate() - 7);
      return { startDate: start, type };
    }
    case "monthly": {
      const start = new Date(now.getFullYear(), 0, 1);
      return { startDate: start, type };
    }
    case "quarterly": {
      const q = Math.floor(now.getMonth() / 3) * 3;
      const start = new Date(now.getFullYear(), q, 1);
      return { startDate: start, type };
    }
    case "yearly": {
      const start = new Date(now.getFullYear() - 1, 0, 1);
      return { startDate: start, type };
    }
    case "custom":
    default:
      return { startDate: new Date(0), type };
  }
}

export async function getFinanceSummary(
  period: PeriodType = "monthly",
): Promise<FinanceSummary> {
  const config = resolvePeriod(period);

  const yearStart = new Date(new Date().getFullYear(), 0, 1);

  const [orders, expenses, allProducts, paymentTransactions, quickBills] =
    await Promise.all([
      prisma.order.findMany({
        where: {
          createdAt: {
            gte:
              period === "monthly" ||
              period === "quarterly" ||
              period === "yearly"
                ? yearStart
                : config.startDate,
          },
          status: { notIn: ["CANCELLED", "ABANDONED"] },
        },
        select: {
          id: true,
          totalAmount: true,
          shipping: true,
          discount: true,
          gst: true,
          createdAt: true,
          paymentMethod: true,
          paymentStatus: true,
          paidAmount: true,
          transactionFee: true,
          orderType: true,
          orderitem: {
            select: {
              id: true,
              quantity: true,
              costPriceSnapshot: true,
              gstSnapshot: true,
              gstAmountAtSale: true,
              product: { select: { costPrice: true } },
            },
          },
        },
      }),
      prisma.expense.findMany({
        where: {
          date: {
            gte:
              period === "monthly" ||
              period === "quarterly" ||
              period === "yearly"
                ? yearStart
                : config.startDate,
          },
        },
        include: { category: true },
      }),
      prisma.product.findMany({
        select: { costPrice: true, stock: true },
      }),
      prisma.paymentTransaction.findMany({
        where: {
          createdAt: {
            gte:
              period === "monthly" ||
              period === "quarterly" ||
              period === "yearly"
                ? yearStart
                : config.startDate,
          },
        },
      }),
      prisma.quickBill.findMany({
        where: {
          createdAt: {
            gte:
              period === "monthly" ||
              period === "quarterly" ||
              period === "yearly"
                ? yearStart
                : config.startDate,
          },
        },
        select: {
          id: true,
          invoiceNumber: true,
          createdAt: true,
          subtotal: true,
          gstAmount: true,
          totalAmount: true,
          totalCost: true,
          grossProfit: true,
          payments: { select: { paymentMode: true, amount: true } },
        },
      }),
    ]);

  const refundLedger = await getCompletedRefundMap(orders.map((o) => o.id));
  const exchangeAdjustments = await getExchangeFinancialAdjustments(orders);
  const refundAmounts = new Map<string, number>();
  for (const o of orders) {
    const amount = refundForOrder(o, refundLedger);
    if (amount > 0) refundAmounts.set(o.id, amount);
  }

  const profit = await calculateProfit(
    orders,
    expenses,
    paymentTransactions,
    refundAmounts,
    exchangeAdjustments,
  );
  const gstData = calculateGSTCollected(orders, exchangeAdjustments);
  const totalInvestment = await calculateInventoryValue(allProducts);
  const expensesByCategory = groupExpensesByCategory(expenses);
  const settlementSummary = await aggregateSettlements(paymentTransactions);
  const exchangeCashEntries = await getExchangeCashEntries(
    orders.map((order) => order.id),
  );
  const cashFlow = buildCashFlow(
    orders,
    expenses,
    paymentTransactions,
    exchangeCashEntries,
    quickBills,
  );

  const monthlyData =
    period === "monthly" || period === "quarterly" || period === "yearly"
      ? await buildMonthlyProfit(
          orders,
          expenses,
          paymentTransactions,
          refundAmounts,
          new Date().getFullYear(),
          exchangeAdjustments,
        )
      : [];

  for (const bill of quickBills) {
    const monthStart = new Date(
      bill.createdAt.getFullYear(),
      bill.createdAt.getMonth(),
      1,
    );
    const monthLabel = monthStart.toLocaleDateString("en-IN", {
      month: "short",
      year: "numeric",
    });
    let month = monthlyData.find((row) => row.month === monthLabel);
    if (!month) {
      month = {
        month: monthLabel,
        grossRevenue: 0,
        refunds: 0,
        netRevenue: 0,
        cogs: 0,
        grossProfit: 0,
        expenses: 0,
        transactionFees: 0,
        gatewayCharges: 0,
        netProfit: 0,
      };
      monthlyData.push(month);
    }
    const revenue = Number(bill.subtotal);
    const cogs = Number(bill.totalCost);
    const grossProfit = Number(bill.grossProfit);
    month.grossRevenue += revenue;
    month.netRevenue += revenue;
    month.cogs += cogs;
    month.grossProfit += grossProfit;
    month.netProfit += grossProfit;
  }

  // ── Online vs Offline channel split ──
  const emptyChannel: ChannelSplit = {
    revenue: 0,
    orders: 0,
    cogs: 0,
    grossProfit: 0,
    expenses: 0,
    transactionFees: 0,
    gatewayCharges: 0,
    netProfit: 0,
    refunds: 0,
  };
  const online = { ...emptyChannel };
  const offline = { ...emptyChannel };

  for (const o of orders) {
    const ch = o.orderType === "OFFLINE" ? offline : online;
    const exchangeAdjustment = exchangeAdjustments.get(o.id);
    ch.revenue +=
      Number(o.totalAmount) -
      Number(o.gst ?? 0) +
      (exchangeAdjustment?.revenue ?? 0) -
      (exchangeAdjustment?.gst ?? 0);
    ch.orders += 1;
    ch.transactionFees += o.transactionFee ? Number(o.transactionFee) : 0;

    const refundAmt = refundAmounts.get(o.id) ?? 0;
    ch.refunds += refundAmt;

    let orderCogs = 0;
    if (!refundAmounts.has(o.id)) {
      for (const item of o.orderitem) {
        const cp = item.costPriceSnapshot
          ? Number(item.costPriceSnapshot)
          : Number(item.product.costPrice);
        orderCogs += item.quantity * cp;
      }
    }
    ch.cogs +=
      orderCogs + (refundAmt > 0 ? 0 : (exchangeAdjustment?.cogs ?? 0));
  }

  for (const bill of quickBills) {
    offline.revenue += Number(bill.subtotal);
    offline.orders += 1;
    offline.cogs += Number(bill.totalCost);
    offline.grossProfit += Number(bill.grossProfit);
  }

  online.grossProfit = online.revenue - online.refunds - online.cogs;
  offline.grossProfit = offline.revenue - offline.refunds - offline.cogs;

  // Attribute expenses proportionally by revenue
  const totalRev = online.revenue + offline.revenue;
  if (totalRev > 0) {
    const onlineShare = online.revenue / totalRev;
    const offlineShare = offline.revenue / totalRev;
    online.expenses = profit.totalExpenses * onlineShare;
    offline.expenses = profit.totalExpenses * offlineShare;
  }

  // Attribute gateway charges proportionally by transaction fees
  const totalTxFees = online.transactionFees + offline.transactionFees;
  if (totalTxFees > 0) {
    const onlineTxFeeShare = online.transactionFees / totalTxFees;
    const offlineTxFeeShare = offline.transactionFees / totalTxFees;
    online.gatewayCharges = profit.gatewayCharges * onlineTxFeeShare;
    offline.gatewayCharges = profit.gatewayCharges * offlineTxFeeShare;
  }

  online.netProfit =
    online.grossProfit -
    online.expenses -
    online.transactionFees -
    online.gatewayCharges;
  offline.netProfit =
    offline.grossProfit -
    offline.expenses -
    offline.transactionFees -
    offline.gatewayCharges;

  const offlinePaymentBreakdown = quickBills.reduce(
    (totals, bill) => {
      for (const payment of bill.payments) {
        const amount = Number(payment.amount);
        if (payment.paymentMode === "CASH") totals.cash += amount;
        if (payment.paymentMode === "UPI") totals.upi += amount;
        if (payment.paymentMode === "OTHER") totals.other += amount;
      }
      return totals;
    },
    { cash: 0, upi: 0, other: 0 },
  );
  for (const order of orders) {
    if (order.orderType !== "OFFLINE") continue;
    const paidAmount =
      Number(order.paidAmount) ||
      (order.paymentStatus === "PAID" ? Number(order.totalAmount) : 0);
    if (order.paymentMethod === "CASH") {
      offlinePaymentBreakdown.cash += paidAmount;
    } else if (order.paymentMethod === "UPI") {
      offlinePaymentBreakdown.upi += paidAmount;
    } else {
      offlinePaymentBreakdown.other += paidAmount;
    }
  }
  const quickBillRevenue = quickBills.reduce(
    (sum, bill) => sum + Number(bill.subtotal),
    0,
  );
  const quickBillCost = quickBills.reduce(
    (sum, bill) => sum + Number(bill.totalCost),
    0,
  );
  const totalRevenue = profit.grossRevenue + quickBillRevenue;
  const totalCOGS = profit.cogs + quickBillCost;
  const grossProfit =
    profit.grossProfit +
    quickBills.reduce((sum, bill) => sum + Number(bill.grossProfit), 0);
  const netProfit =
    profit.netProfit +
    quickBills.reduce((sum, bill) => sum + Number(bill.grossProfit), 0);
  const totalGST =
    gstData.totalGST +
    quickBills.reduce((sum, bill) => sum + Number(bill.gstAmount), 0);

  return {
    period,
    totalRevenue,
    totalOrders: orders.length + quickBills.length,
    totalCOGS,
    grossProfit,
    grossMargin:
      totalRevenue > 0
        ? Math.round((grossProfit / totalRevenue) * 10000) / 100
        : 0,
    totalExpenses: profit.totalExpenses,
    totalTransactionFees: profit.totalTransactionFees,
    totalGatewayCharges: profit.gatewayCharges,
    netProfit,
    netMargin:
      totalRevenue > 0
        ? Math.round((netProfit / totalRevenue) * 10000) / 100
        : 0,
    totalInvestment,
    totalGST,
    refunds: profit.refunds,
    expensesByCategory,
    monthlyData,
    settlementSummary,
    cashFlow,
    offlinePaymentBreakdown,
    online,
    offline,
  };
}

export async function getDashboardWidgets() {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);

  const [
    todayOrders,
    monthOrders,
    yearOrders,
    allProducts,
    todayExpenses,
    pendingTx,
    quickBills,
  ] = await Promise.all([
    prisma.order.findMany({
      where: {
        createdAt: { gte: todayStart },
        status: { notIn: ["CANCELLED"] },
      },
      select: {
        id: true,
        totalAmount: true,
        transactionFee: true,
        gst: true,
        paymentStatus: true,
        orderType: true,
        paymentMethod: true,
        paidAmount: true,
      },
    }),
    prisma.order.findMany({
      where: {
        createdAt: { gte: monthStart },
        status: { notIn: ["CANCELLED"] },
      },
      select: {
        id: true,
        totalAmount: true,
        transactionFee: true,
        gst: true,
        paymentStatus: true,
        orderitem: {
          select: {
            id: true,
            quantity: true,
            costPriceSnapshot: true,
            product: { select: { costPrice: true } },
          },
        },
      },
    }),
    prisma.order.findMany({
      where: {
        createdAt: { gte: yearStart },
        status: { notIn: ["CANCELLED"] },
      },
      select: {
        id: true,
        totalAmount: true,
        transactionFee: true,
        gst: true,
        paymentStatus: true,
        orderType: true,
        paymentMethod: true,
        paidAmount: true,
      },
    }),
    prisma.product.findMany({ select: { costPrice: true, stock: true } }),
    prisma.expense.findMany({
      where: { date: { gte: todayStart } },
      select: { amount: true },
    }),
    prisma.paymentTransaction.findMany({
      where: { settlementStatus: "PENDING" },
      select: {
        grossAmount: true,
        netSettlement: true,
        gatewayFee: true,
        gatewayGST: true,
      },
    }),
    prisma.quickBill.findMany({
      where: { createdAt: { gte: yearStart } },
      select: {
        subtotal: true,
        gstAmount: true,
        totalAmount: true,
        totalCost: true,
        grossProfit: true,
        createdAt: true,
        payments: { select: { paymentMode: true, amount: true } },
      },
    }),
  ]);

  const exchangeAdjustments = await getExchangeFinancialAdjustments([
    ...todayOrders,
    ...monthOrders,
    ...yearOrders,
  ]);
  const [todayRefundMap, monthRefundMap, yearRefundMap] = await Promise.all([
    getCompletedRefundMap(todayOrders.map((o) => o.id)),
    getCompletedRefundMap(monthOrders.map((o) => o.id)),
    getCompletedRefundMap(yearOrders.map((o) => o.id)),
  ]);

  const todayRevenue = todayOrders.reduce(
    (s, o) =>
      s +
      Number(o.totalAmount) -
      Number(o.gst ?? 0) +
      (exchangeAdjustments.get(o.id)?.revenue ?? 0) -
      (exchangeAdjustments.get(o.id)?.gst ?? 0),
    0,
  );
  const todayRefunds = todayOrders.reduce(
    (s, o) => s + refundForOrder(o, todayRefundMap),
    0,
  );
  const todayNetRevenue = todayRevenue - todayRefunds;
  const todayBills = quickBills.filter((bill) => bill.createdAt >= todayStart);
  const monthBills = quickBills.filter((bill) => bill.createdAt >= monthStart);
  const todayTxFees = todayOrders.reduce(
    (s, o) => s + (o.transactionFee ? Number(o.transactionFee) : 0),
    0,
  );
  const todayGST =
    todayOrders.reduce(
      (s, o) =>
        s + Number(o.gst ?? 0) + (exchangeAdjustments.get(o.id)?.gst ?? 0),
      0,
    ) + todayBills.reduce((sum, bill) => sum + Number(bill.gstAmount), 0);
  const todayBillRevenue = todayBills.reduce(
    (sum, bill) => sum + Number(bill.subtotal),
    0,
  );
  const todayBillProfit = todayBills.reduce(
    (sum, bill) => sum + Number(bill.grossProfit),
    0,
  );
  const todayExpensesTotal = todayExpenses.reduce(
    (s, e) => s + Number(e.amount),
    0,
  );

  const { totalCOGS: monthOrderCOGS } = await (async () => {
    let cogs = 0;
    for (const o of monthOrders) {
      if (monthRefundMap.has(o.id)) continue;
      for (const item of o.orderitem) {
        const cp = item.costPriceSnapshot
          ? Number(item.costPriceSnapshot)
          : Number(item.product.costPrice);
        cogs += item.quantity * cp;
      }
      cogs += exchangeAdjustments.get(o.id)?.cogs ?? 0;
    }
    return { totalCOGS: Math.round(cogs * 100) / 100 };
  })();
  const monthCOGS =
    monthOrderCOGS +
    monthBills.reduce((sum, bill) => sum + Number(bill.totalCost), 0);

  const monthRevenue =
    monthOrders.reduce(
      (s, o) =>
        s +
        Number(o.totalAmount) -
        Number(o.gst ?? 0) +
        (exchangeAdjustments.get(o.id)?.revenue ?? 0) -
        (exchangeAdjustments.get(o.id)?.gst ?? 0),
      0,
    ) + monthBills.reduce((sum, bill) => sum + Number(bill.subtotal), 0);
  const monthRefunds = monthOrders.reduce(
    (s, o) => s + refundForOrder(o, monthRefundMap),
    0,
  );
  const monthNetRevenue = monthRevenue - monthRefunds;
  const monthExpensesTotal = (
    await prisma.expense.findMany({
      where: { date: { gte: monthStart } },
      select: { amount: true },
    })
  ).reduce((s, e) => s + Number(e.amount), 0);

  const yearRevenue =
    yearOrders.reduce(
      (s, o) =>
        s +
        Number(o.totalAmount) -
        Number(o.gst ?? 0) +
        (exchangeAdjustments.get(o.id)?.revenue ?? 0) -
        (exchangeAdjustments.get(o.id)?.gst ?? 0),
      0,
    ) + quickBills.reduce((sum, bill) => sum + Number(bill.subtotal), 0);
  const yearRefunds = yearOrders.reduce(
    (s, o) => s + refundForOrder(o, yearRefundMap),
    0,
  );
  const yearNetRevenue = yearRevenue - yearRefunds;

  const totalInvestment = await calculateInventoryValue(allProducts);
  const pendingSettlements = pendingTx.reduce(
    (s, t) => s + Number(t.netSettlement ?? t.grossAmount),
    0,
  );
  const pendingFees = pendingTx.reduce(
    (s, t) => s + Number(t.gatewayFee ?? 0) + Number(t.gatewayGST ?? 0),
    0,
  );
  const offlinePaymentBreakdown = quickBills.reduce(
    (totals, bill) => {
      for (const payment of bill.payments) {
        if (payment.paymentMode === "CASH") {
          totals.cash += Number(payment.amount);
        } else if (payment.paymentMode === "UPI") {
          totals.upi += Number(payment.amount);
        } else {
          totals.other += Number(payment.amount);
        }
      }
      return totals;
    },
    { cash: 0, upi: 0, other: 0 },
  );
  for (const order of yearOrders) {
    if (order.orderType !== "OFFLINE") continue;
    const paidAmount =
      Number(order.paidAmount) ||
      (order.paymentStatus === "PAID" ? Number(order.totalAmount) : 0);
    if (order.paymentMethod === "CASH") {
      offlinePaymentBreakdown.cash += paidAmount;
    } else if (order.paymentMethod === "UPI") {
      offlinePaymentBreakdown.upi += paidAmount;
    } else {
      offlinePaymentBreakdown.other += paidAmount;
    }
  }

  return {
    today: {
      revenue: Math.round(todayNetRevenue + todayBillRevenue),
      profit: Math.round(
        todayNetRevenue - todayExpensesTotal + todayBillProfit,
      ),
      expenses: Math.round(todayExpensesTotal),
      gatewayCharges: Math.round(todayTxFees),
      gst: Math.round(todayGST),
    },
    month: {
      revenue: Math.round(monthNetRevenue),
      profit: Math.round(monthNetRevenue - monthCOGS - monthExpensesTotal),
      expenses: Math.round(monthExpensesTotal),
    },
    year: { revenue: Math.round(yearNetRevenue) },
    offlinePaymentBreakdown,
    inventoryInvestment: Math.round(totalInvestment),
    pendingSettlements: Math.round(pendingSettlements),
    pendingFees: Math.round(pendingFees),
    refundAmount: Math.round(yearRefunds),
  };
}
