ALTER TABLE "QuickBillItem"
ADD COLUMN "productId" TEXT,
ADD COLUMN "variantId" TEXT;

CREATE INDEX "QuickBillItem_productId_idx" ON "QuickBillItem"("productId");
CREATE INDEX "QuickBillItem_variantId_idx" ON "QuickBillItem"("variantId");

ALTER TABLE "QuickBillItem"
ADD CONSTRAINT "QuickBillItem_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "product"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "QuickBillItem"
ADD CONSTRAINT "QuickBillItem_variantId_fkey"
FOREIGN KEY ("variantId") REFERENCES "productvariant"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
