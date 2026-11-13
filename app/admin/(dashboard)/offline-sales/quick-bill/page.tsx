import PageContainer from "@/components/admin/common/page-container";
import PageHeader from "@/components/admin/common/page-header";
import QuickBillForm from "@/components/admin/quick-billing/quick-bill-form";

export const dynamic = "force-dynamic";

export default function QuickBillPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Quick Billing"
        subtitle="Manual offline invoice"
        description="Create a counter-sale invoice without adding products to the online catalogue or changing inventory."
      />
      <QuickBillForm />
    </PageContainer>
  );
}
