import {
  Package,
  ShoppingCart,
  Users,
  IndianRupee,
  TrendingUp,
  Store,
} from "lucide-react";

import { prisma } from "@/lib/prisma";
import RevenueChart from "@/components/admin/dashboard/charts/revenue-chart";
import OrdersChart from "@/components/admin/dashboard/charts/order-chart";
import DailySalesChart from "@/components/admin/dashboard/charts/daily-sales-chart";
import TopProducts from "@/components/admin/dashboard/top-products";
import LatestCustomers from "@/components/admin/dashboard/latest-customers";
import InventoryStatus from "@/components/admin/dashboard/inventory-status";
import {
  getDashboardAnalytics,
  getDashboardDailyAnalytics,
} from "@/lib/dashboard";
import StatsCard from "@/components/admin/dashboard/stats-card";
import DashboardHeader from "@/components/admin/dashboard/dashboard-header";
import QuickActions from "@/components/admin/dashboard/quick-actions";
import LowStock from "@/components/admin/dashboard/low-stock";
import RecentOrders from "@/components/admin/dashboard/recent-orders";
import PendingItems from "@/components/admin/dashboard/pending-items";
import { getFinanceSummary } from "@/lib/finance/finance.service";

export default async function DashboardPage() {
  let totalProducts = 0;
  let totalOrders = 0;
  let totalCustomers = 0;
  let totalRevenue = 0;
  let todayOrders = 0;
  let todayRevenue = 0;
  let chartData = null;
  let dailyChartData = null;
  let financeData: Awaited<ReturnType<typeof getFinanceSummary>> | null = null;

  try {
    const now = new Date();
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );

    const [
      products,
      orders,
      customers,
      revenue,
      tOrders,
      tRevenue,
      refundSum,
      tRefundSum,
      quickBillCount,
      todayQuickBillCount,
      quickBillRevenue,
      todayQuickBillRevenue,
    ] = await Promise.all([
      prisma.product.count(),
      prisma.order.count({
        where: { status: { notIn: ["CANCELLED", "ABANDONED"] } },
      }),
      prisma.user.count({ where: { role: "CUSTOMER" } }),
      prisma.order.aggregate({
        _sum: { totalAmount: true, gst: true },
        where: { status: { notIn: ["CANCELLED", "ABANDONED"] } },
      }),
      prisma.order.count({
        where: {
          createdAt: { gte: todayStart },
          status: { notIn: ["CANCELLED", "ABANDONED"] },
        },
      }),
      prisma.order.aggregate({
        _sum: { totalAmount: true, gst: true },
        where: {
          createdAt: { gte: todayStart },
          status: { notIn: ["CANCELLED", "ABANDONED"] },
        },
      }),
      prisma.refund.aggregate({
        _sum: { amount: true },
        where: { status: "COMPLETED", completedAt: { not: null } },
      }),
      prisma.refund.aggregate({
        _sum: { amount: true },
        where: { status: "COMPLETED", completedAt: { gte: todayStart } },
      }),
      prisma.quickBill.count(),
      prisma.quickBill.count({ where: { createdAt: { gte: todayStart } } }),
      prisma.quickBill.aggregate({ _sum: { subtotal: true } }),
      prisma.quickBill.aggregate({
        _sum: { subtotal: true },
        where: { createdAt: { gte: todayStart } },
      }),
    ]);

    totalProducts = products;
    totalOrders = orders + quickBillCount;
    totalCustomers = customers;
    totalRevenue =
      Number(revenue._sum.totalAmount ?? 0) -
      Number(revenue._sum.gst ?? 0) -
      Number(refundSum._sum.amount ?? 0) +
      Number(quickBillRevenue._sum.subtotal ?? 0);
    todayOrders = tOrders + todayQuickBillCount;
    todayRevenue =
      Number(tRevenue._sum.totalAmount ?? 0) -
      Number(tRevenue._sum.gst ?? 0) -
      Number(tRefundSum._sum.amount ?? 0) +
      Number(todayQuickBillRevenue._sum.subtotal ?? 0);

    [chartData, dailyChartData] = await Promise.all([
      getDashboardAnalytics(),
      getDashboardDailyAnalytics(),
    ]);
  } catch {
    // Keep the dashboard available with zeroed metrics when the database is unavailable.
  }

  try {
    financeData = await getFinanceSummary("monthly");
  } catch {
    financeData = null;
  }

  return (
    <>
      <DashboardHeader />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-5 mb-6 sm:mb-8">
        <StatsCard
          title="Total Products"
          value={totalProducts}
          icon={<Package size={22} />}
          accent="amber"
        />
        <StatsCard
          title="Total Orders"
          value={totalOrders}
          icon={<ShoppingCart size={22} />}
          accent="blue"
        />
        <StatsCard
          title="Customers"
          value={totalCustomers}
          icon={<Users size={22} />}
          accent="purple"
        />
        <StatsCard
          title="Total Revenue"
          value={`₹${totalRevenue.toLocaleString("en-IN")}`}
          icon={<IndianRupee size={22} />}
          accent="emerald"
        />
        <StatsCard
          title="Today's Revenue"
          value={`₹${todayRevenue.toLocaleString("en-IN")}`}
          subtitle={`${todayOrders} order${todayOrders !== 1 ? "s" : ""} today`}
          icon={<TrendingUp size={22} />}
          accent="amber"
        />
      </div>

      {financeData && (
        <section className="mb-6 sm:mb-8">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-white">
                Sales &amp; billing
              </h2>
              <p className="text-xs text-slate-500">
                Year to date · Quick Bill GST is excluded from revenue and
                profit.
              </p>
            </div>
            <a
              href="/admin/finance"
              className="text-xs font-semibold text-amber-300 hover:text-amber-200"
            >
              Open finance →
            </a>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <StatsCard
              title="Online Sales"
              value={`₹${financeData.online.revenue.toLocaleString("en-IN")}`}
              subtitle={`${financeData.online.orders} orders`}
              icon={<TrendingUp size={20} />}
              accent="emerald"
            />
            <StatsCard
              title="Offline Sales"
              value={`₹${financeData.offline.revenue.toLocaleString("en-IN")}`}
              subtitle={`${financeData.offline.orders} invoices`}
              icon={<Store size={20} />}
              accent="purple"
            />
            <StatsCard
              title="Combined Revenue"
              value={`₹${financeData.totalRevenue.toLocaleString("en-IN")}`}
              icon={<IndianRupee size={20} />}
              accent="blue"
            />
            <StatsCard
              title="GST Collected"
              value={`₹${financeData.totalGST.toLocaleString("en-IN")}`}
              icon={<IndianRupee size={20} />}
              accent="amber"
            />
            <StatsCard
              title="Offline Gross Profit"
              value={`₹${financeData.offline.grossProfit.toLocaleString("en-IN")}`}
              icon={<TrendingUp size={20} />}
              accent="emerald"
            />
          </div>
          <div className="mt-3 grid gap-3 rounded-xl border border-white/5 bg-[#111827] p-4 sm:grid-cols-[1fr_auto] sm:items-center">
            <div>
              <div className="mb-2 flex justify-between text-xs font-semibold">
                <span className="text-emerald-300">
                  Online · ₹{financeData.online.revenue.toLocaleString("en-IN")}
                </span>
                <span className="text-fuchsia-300">
                  Offline · ₹
                  {financeData.offline.revenue.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-white/5">
                <div
                  className="bg-emerald-400"
                  style={{
                    width: `${financeData.totalRevenue > 0 ? (financeData.online.revenue / financeData.totalRevenue) * 100 : 0}%`,
                  }}
                />
                <div
                  className="bg-fuchsia-400"
                  style={{
                    width: `${financeData.totalRevenue > 0 ? (financeData.offline.revenue / financeData.totalRevenue) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-3 text-xs text-slate-400">
              <span>
                Cash ₹
                {financeData.offlinePaymentBreakdown.cash.toLocaleString(
                  "en-IN",
                )}
              </span>
              <span>
                UPI ₹
                {financeData.offlinePaymentBreakdown.upi.toLocaleString(
                  "en-IN",
                )}
              </span>
              <span>
                Other ₹
                {financeData.offlinePaymentBreakdown.other.toLocaleString(
                  "en-IN",
                )}
              </span>
            </div>
          </div>
        </section>
      )}

      <div className="mb-4 sm:mb-6">
        <PendingItems />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RecentOrders />
        </div>
        <div>
          <QuickActions />
        </div>
      </div>

      <div className="mt-4 sm:mt-6">
        <LowStock />
      </div>

      <div className="mt-4 sm:mt-6 grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
        {chartData && <RevenueChart data={chartData} />}
        {chartData && <OrdersChart data={chartData} />}
      </div>

      {dailyChartData && (
        <div className="mt-4 sm:mt-6">
          <DailySalesChart data={dailyChartData} />
        </div>
      )}

      <div className="mt-4 sm:mt-6 grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        <TopProducts />
        <LatestCustomers />
        <InventoryStatus />
      </div>
    </>
  );
}
