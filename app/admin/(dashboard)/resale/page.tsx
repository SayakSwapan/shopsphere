import PageContainer from "@/components/admin/common/page-container";
import PageHeader from "@/components/admin/common/page-header";
import ProductSaleForm from "@/components/admin/quick-billing/product-sale-form";

export const dynamic = "force-dynamic";

export default function ResalePage() {
  return (
    <PageContainer>
      <PageHeader
        title="Resell Products"
        subtitle="Record resale revenue and inventory movement"
        description="Set this resale's own selling price; catalogue last selling prices are not used. For each line, choose either a catalogue product or a custom item. GST is optional."
      />
      <ProductSaleForm purpose="resale" />
    </PageContainer>
  );
}
