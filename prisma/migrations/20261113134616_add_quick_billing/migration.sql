CREATE TYPE "QuickBillPaymentMode" AS ENUM ('CASH', 'UPI', 'OTHER');

CREATE TABLE "QuickBill" (
    "id" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "customerName" TEXT,
    "customerPhone" TEXT,
    "paymentMode" "QuickBillPaymentMode" NOT NULL,
    "subtotal" DECIMAL(10,2) NOT NULL,
    "gstAmount" DECIMAL(10,2) NOT NULL,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "totalCost" DECIMAL(10,2) NOT NULL,
    "grossProfit" DECIMAL(10,2) NOT NULL,
    "profitMargin" DECIMAL(7,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,

    CONSTRAINT "QuickBill_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QuickBillItem" (
    "id" TEXT NOT NULL,
    "quickBillId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "quantity" INTEGER NOT NULL,
    "costPrice" DECIMAL(10,2) NOT NULL,
    "sellingPrice" DECIMAL(10,2) NOT NULL,
    "gstPercentage" DECIMAL(5,2) NOT NULL,
    "priceIncludesGst" BOOLEAN NOT NULL,
    "taxableAmount" DECIMAL(10,2) NOT NULL,
    "gstAmount" DECIMAL(10,2) NOT NULL,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuickBillItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QuickBillPayment" (
    "id" TEXT NOT NULL,
    "quickBillId" TEXT NOT NULL,
    "paymentMode" "QuickBillPaymentMode" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuickBillPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "QuickBill_invoiceNumber_key" ON "QuickBill"("invoiceNumber");
CREATE UNIQUE INDEX "QuickBill_idempotencyKey_key" ON "QuickBill"("idempotencyKey");
CREATE INDEX "QuickBill_createdAt_idx" ON "QuickBill"("createdAt");
CREATE INDEX "QuickBill_paymentMode_createdAt_idx" ON "QuickBill"("paymentMode", "createdAt");
CREATE INDEX "QuickBill_customerPhone_idx" ON "QuickBill"("customerPhone");
CREATE INDEX "QuickBillItem_quickBillId_idx" ON "QuickBillItem"("quickBillId");
CREATE INDEX "QuickBillPayment_quickBillId_idx" ON "QuickBillPayment"("quickBillId");
CREATE INDEX "QuickBillPayment_paymentMode_createdAt_idx" ON "QuickBillPayment"("paymentMode", "createdAt");

ALTER TABLE "QuickBill" ADD CONSTRAINT "QuickBill_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "QuickBillItem" ADD CONSTRAINT "QuickBillItem_quickBillId_fkey"
FOREIGN KEY ("quickBillId") REFERENCES "QuickBill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "QuickBillPayment" ADD CONSTRAINT "QuickBillPayment_quickBillId_fkey"
FOREIGN KEY ("quickBillId") REFERENCES "QuickBill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
