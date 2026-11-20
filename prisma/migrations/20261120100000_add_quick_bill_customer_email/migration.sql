ALTER TABLE "QuickBill" ADD COLUMN "customerEmail" TEXT;

CREATE INDEX "QuickBill_customerEmail_idx" ON "QuickBill"("customerEmail");
