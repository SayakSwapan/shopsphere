import { prisma } from "./prisma";
import { getCompletedRefundMap } from "./finance/refund.service";
import { getExchangeFinancialAdjustments } from "./finance/exchange.service";

export async function getDashboardAnalytics() {
  const [orders, quickBills] = await Promise.all([
    prisma.order.findMany({
      where: {
        status: { notIn: ["CANCELLED", "ABANDONED"] },
      },
      select: {
        createdAt: true,
        totalAmount: true,
        gst: true,
        id: true,
      },
    }),
    prisma.quickBill.findMany({
      select: { createdAt: true, subtotal: true },
    }),
  ]);

  const refundMap = await getCompletedRefundMap(orders.map((o) => o.id));
  const exchangeAdjustments = await getExchangeFinancialAdjustments(orders);

  const revenueData = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ].map((month) => ({
    month,

    revenue: 0,

    orders: 0,
  }));

  orders.forEach((order) => {
    const month = order.createdAt.getMonth();

    revenueData[month].revenue +=
      Number(order.totalAmount) -
      Number(order.gst ?? 0) -
      (refundMap.get(order.id) ?? 0) +
      (exchangeAdjustments.get(order.id)?.revenue ?? 0) -
      (exchangeAdjustments.get(order.id)?.gst ?? 0);

    revenueData[month].orders++;
  });

  quickBills.forEach((bill) => {
    const month = bill.createdAt.getMonth();
    revenueData[month].revenue += Number(bill.subtotal);
    revenueData[month].orders++;
  });

  return revenueData;
}

export async function getDashboardDailyAnalytics(days = 14) {
  const end = new Date();
  const todayStart = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const start = new Date(todayStart);
  start.setDate(start.getDate() - Math.max(1, days - 1));

  const [orders, quickBills] = await Promise.all([
    prisma.order.findMany({
      where: {
        createdAt: { gte: start },
        status: { notIn: ["CANCELLED", "ABANDONED"] },
      },
      select: {
        id: true,
        createdAt: true,
        totalAmount: true,
        gst: true,
        orderType: true,
      },
    }),
    prisma.quickBill.findMany({
      where: { createdAt: { gte: start } },
      select: { createdAt: true, subtotal: true },
    }),
  ]);
  const refundMap = await getCompletedRefundMap(
    orders.map((order) => order.id),
  );
  const exchangeAdjustments = await getExchangeFinancialAdjustments(orders);

  const data = Array.from({ length: Math.max(1, days) }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return {
      date,
      day: date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
      }),
      online: 0,
      offline: 0,
      total: 0,
    };
  });
  const byDay = new Map(data.map((row) => [row.date.toDateString(), row]));

  for (const order of orders) {
    const row = byDay.get(order.createdAt.toDateString());
    if (!row) continue;
    const revenue =
      Number(order.totalAmount) -
      Number(order.gst ?? 0) -
      (refundMap.get(order.id) ?? 0) +
      (exchangeAdjustments.get(order.id)?.revenue ?? 0) -
      (exchangeAdjustments.get(order.id)?.gst ?? 0);
    if (order.orderType === "OFFLINE") row.offline += revenue;
    else row.online += revenue;
  }
  for (const bill of quickBills) {
    const row = byDay.get(bill.createdAt.toDateString());
    if (row) row.offline += Number(bill.subtotal);
  }
  for (const row of data) {
    row.online = Math.round(row.online * 100) / 100;
    row.offline = Math.round(row.offline * 100) / 100;
    row.total = Math.round((row.online + row.offline) * 100) / 100;
  }

  return data.map(({ day, online, offline, total }) => ({
    day,
    online,
    offline,
    total,
  }));
}
