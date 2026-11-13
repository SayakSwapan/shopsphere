import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import PageContainer from "@/components/admin/common/page-container";
import PageHeader from "@/components/admin/common/page-header";
import QuickBillHistory from "@/components/admin/quick-billing/quick-bill-history";

export const dynamic = "force-dynamic";

export default function QuickBillHistoryPage() {
  return (
    <PageContainer>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/offline-sales"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft size={16} />
          Offline sales
        </Link>
        <Link
          href="/admin/offline-sales/quick-bill"
          className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300"
        >
          <Plus size={16} />
          Create quick bill
        </Link>
      </div>
      <PageHeader
        title="Quick Bill Invoices"
        subtitle="Manual offline sales"
        description="Search, filter, inspect and download invoices for manually entered counter-sale products."
      />
      <QuickBillHistory />
    </PageContainer>
  );
}
