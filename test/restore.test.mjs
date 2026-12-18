import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeReceipt, mergeRegister } from "../dist/restore.js";

const item = { name: "حليب", price: 500, quantity: 2 };
const basket = id => ({ id, nextManualKey: -2, entries: [[-1, item]] });
const newSale = () => ({ id: "fresh", nextManualKey: -1, entries: [] });
const receipt = { id: 3, saleId: "sold", created: 100, items: [item], total: 1000 };
const local = { key: "register", version: 4, active: basket("sold"), parked: [basket("open")] };

test("restoring a completed sale clears the stale active draft even without a backup register", () => {
  const restored = mergeRegister(local, undefined, [receipt], newSale);
  assert.equal(restored.version, 5);
  assert.deepEqual(restored.active, newSale());
  assert.deepEqual(restored.parked, [basket("open")]);
  assert.equal(local.active.id, "sold");
});

test("restore skips completed drafts on both sides and repeated imports do not duplicate live baskets", () => {
  const current = { ...local, active: basket("live"), parked: [basket("sold"), basket("open")] };
  const imported = { ...local, parked: [basket("open"), basket("another")] };
  const once = mergeRegister(current, imported, [receipt], newSale);
  const twice = mergeRegister(once, imported, [receipt], newSale);
  assert.deepEqual(twice.active, basket("live"));
  assert.deepEqual(twice.parked.map(sale => sale.id), ["open", "another"]);
});

test("conflicting local edits abort the restore instead of erasing items", () => {
  const changedSale = { ...receipt, items: [{ ...item, quantity: 1 }], total: 500 };
  assert.throws(() => mergeRegister(local, undefined, [changedSale], newSale), /basket-conflict/);
});

test("a longer ledger extends the original sale and preserves its local number", () => {
  const payment = { kind: "payment", id: "p", amount: 1000, method: "cash", status: "confirmed", at: 200 };
  const paid = { ...receipt, id: 77, ledger: [payment], paymentRefs: [] };
  const restored = mergeReceipt(receipt, paid);
  assert.equal(restored.id, receipt.id);
  assert.deepEqual(restored.ledger, [payment]);
  assert.equal(mergeReceipt(restored, receipt), restored);
  assert.equal(mergeReceipt(restored, paid), restored);
  assert.throws(() => mergeReceipt(restored, { ...paid, ledger: [{ ...payment, amount: 500 }] }), /backup-conflict/);
});

test("independent checkouts of the same draft cannot merge different purchases", () => {
  const other = { ...receipt, items: [{ ...item, name: "عصير" }] };
  assert.throws(() => mergeReceipt(receipt, other), /backup-conflict/);
  assert.throws(() => mergeReceipt(receipt, { ...receipt, created: 101 }), /backup-conflict/);
});

test("an empty active slot does not hide a backed-up basket with the same sale ID", () => {
  const current = { ...local, active: newSale() };
  const incoming = { ...local, active: basket("fresh") };
  const restored = mergeRegister(current, incoming, [], newSale);
  assert.deepEqual(restored.active, incoming.active);
});
