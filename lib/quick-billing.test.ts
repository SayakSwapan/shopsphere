import test from "node:test";
import assert from "node:assert/strict";

import { calculateQuickBill } from "./quick-billing";

test("GST-inclusive prices separate taxable revenue from collected GST", () => {
  const bill = calculateQuickBill([
    {
      productName: "Training shirt",
      category: "Apparel",
      quantity: 2,
      costPrice: 300,
      sellingPrice: 1180,
      gstPercentage: 18,
      priceIncludesGst: true,
    },
  ]);

  assert.equal(bill.subtotal, 2000);
  assert.equal(bill.gstAmount, 360);
  assert.equal(bill.totalAmount, 2360);
  assert.equal(bill.totalCost, 600);
  assert.equal(bill.grossProfit, 1400);
  assert.equal(bill.profitMargin, 70);
});

test("GST-exclusive prices add tax to the amount collected", () => {
  const bill = calculateQuickBill([
    {
      productName: "Match ball",
      category: "Equipment",
      quantity: 1,
      costPrice: 500,
      sellingPrice: 1000,
      gstPercentage: 18,
      priceIncludesGst: false,
    },
  ]);

  assert.equal(bill.subtotal, 1000);
  assert.equal(bill.gstAmount, 180);
  assert.equal(bill.totalAmount, 1180);
  assert.equal(bill.grossProfit, 500);
});

test("mixed-rate and zero-GST lines aggregate without changing taxable profit", () => {
  const bill = calculateQuickBill([
    {
      productName: "Item A",
      category: "Other",
      quantity: 1,
      costPrice: 40,
      sellingPrice: 100,
      gstPercentage: 5,
      priceIncludesGst: false,
    },
    {
      productName: "Item B",
      category: "Other",
      quantity: 2,
      costPrice: 10,
      sellingPrice: 50,
      gstPercentage: 0,
      priceIncludesGst: true,
    },
  ]);

  assert.equal(bill.subtotal, 200);
  assert.equal(bill.gstAmount, 5);
  assert.equal(bill.totalAmount, 205);
  assert.equal(bill.totalCost, 60);
  assert.equal(bill.grossProfit, 140);
});
