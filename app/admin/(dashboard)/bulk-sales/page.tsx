import PageContainer from "@/components/admin/common/page-container";
import PageHeader from "@/components/admin/common/page-header";
import ProductSaleForm from "@/components/admin/quick-billing/product-sale-form";

export const dynamic = "force-dynamic";

export default function BulkSalesPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Bulk Product Sale"
        subtitle="Catalogue and custom counter sales"
        description="Set bulk selling prices independently of the catalogue's last selling price. Catalogue items use their current cost and update stock; custom items do not affect inventory."
      />
      <ProductSaleForm purpose="bulk" />
    </PageContainer>
  );
}
