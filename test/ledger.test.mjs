import assert from "node:assert/strict";
import { test } from "node:test";
import { receiptAction, receiptLines, receiptState } from "../dist/ledger.js";

const sale = { items: [{ name: "حليب", price: 500, quantity: 2 }], total: 1000 };

test("a pending transfer blocks another payment until it is resolved", () => {
  const pending = receiptAction(sale, { kind: "payment", amount: 500, method: "palpay", status: "pending" }, "transfer", 1).receipt;
  const payment = { kind: "payment", amount: 500, method: "cash" };
  assert.equal(receiptAction(pending, payment, "cash", 2).error, "pending");
  assert.equal(receiptAction(pending, { kind: "credit", label: "أحمد" }, "debt", 2).error, "pending");

  const verified = receiptAction(pending, { kind: "verify", paymentId: "transfer" }, "verify", 2).receipt;
  const paid = receiptAction(verified, payment, "cash", 3).receipt;
  assert.equal(receiptState(paid).balance, 0);
});

test("old overlapping payments still replay and an excess transfer needs explicit confirmation", () => {
  const pending = receiptAction(sale, { kind: "payment", amount: 1000, method: "palpay", status: "pending" }, "transfer", 1).receipt;
  const legacy = receiptAction(pending, { kind: "payment", amount: 1000, method: "cash" }, "cash", 2, { replay: true }).receipt;
  const verify = { kind: "verify", paymentId: "transfer" };
  assert.equal(receiptAction(legacy, verify, "verify", 3).error, "excess");
  for (const result of [
    receiptAction(legacy, { ...verify, acceptExcess: true }, "verify", 3),
    receiptAction(legacy, verify, "verify", 3, { replay: true }),
  ]) assert.equal(receiptState(result.receipt).balance, -1000);
});

test("returned quantities reduce the remaining items without rewriting the original sale", () => {
  const action = { kind: "return", lineIndex: 0, quantity: 1, reason: "أعاده الزبون" };
  const partial = receiptAction(sale, action, "return-one", 1).receipt;
  assert.equal(receiptLines(partial)[0].quantity, 1);
  assert.equal(receiptLines(partial)[0].returnedQuantity, 1);
  const full = receiptAction(partial, action, "return-two", 2).receipt;
  assert.equal(receiptLines(full)[0].quantity, 0);
  assert.equal(receiptState(full).total, 0);
  assert.equal(full.items[0].quantity, 2);
  assert.equal(receiptAction(full, action, "extra-return", 3).error, "amount");
});

test("a linked bill becomes debt only after credit is recorded for its customer", () => {
  const linked = { ...sale, customerId: "regular" };
  assert.equal(receiptState(linked).credit, "");
  const credit = { kind: "credit", customerId: "regular", label: "أحمد" };
  assert.equal(receiptAction(linked, { ...credit, customerId: "other" }, "debt", 1).error, "invalid");
  const debt = receiptAction(linked, credit, "debt", 1).receipt;
  assert.equal(debt.customerId, "regular");
  assert.equal(receiptState(debt).credit, "أحمد");
  assert.equal(receiptAction(debt, credit, "second-debt", 2).error, "invalid");
});

test("direct transfers above the remaining balance require confirmation, but old entries still replay", () => {
  const partial = receiptAction(sale, { kind: "payment", method: "cash", amount: 300 }, "cash", 1).receipt;
  const transfer = { kind: "payment", method: "palpay", amount: 800 };
  assert.equal(receiptAction(partial, transfer, "p", 2).error, "excess");
  const accepted = { ...transfer, acceptExcess: true };
  assert.equal(receiptAction(partial, { ...accepted, status: "pending" }, "p", 2).error, "amount");
  assert.equal(receiptAction(partial, { ...accepted, method: "cash" }, "p", 2).error, "amount");
  const paid = receiptAction(partial, accepted, "p", 2).receipt;
  assert.equal(receiptState(paid).balance, -100);
  assert.deepEqual(receiptAction(partial, transfer, "p", 2, { replay: true }).receipt, paid);
  const refunded = receiptAction(paid, { kind: "refund", method: "cash", amount: 100, reason: "الباقي" }, "r", 3).receipt;
  assert.equal(receiptState(refunded).balance, 0);
});
