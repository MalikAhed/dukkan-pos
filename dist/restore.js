// A backup can be newer than the register on this device. Never leave a
// draft that would collide with an already-issued receipt at checkout.
export function mergeRegister(current, incoming, receipts, newSale) {
  const completed = new Map(receipts.filter(receipt => receipt.saleId).map(receipt => [receipt.saleId, receipt]));
  function stillOpen(sale) {
    const receipt = completed.get(sale.id);
    if (!receipt) return true;
    const items = sale.entries.map(([, item]) => item);
    // A cashier may have changed the basket independently on this device.
    // Abort the transaction instead of silently losing those local changes.
    if (items.length && JSON.stringify(items) !== JSON.stringify(receipt.items)) throw new Error("basket-conflict");
    return false;
  }
  const register = {
    key: "register",
    version: (current?.version ?? 0) + 1,
    active: current && stillOpen(current.active) ? current.active : newSale(),
    parked: current ? current.parked.filter(stillOpen) : [],
  };
  if (!incoming) return register;

  const resumed = new Set(register.parked.map(sale => sale.id));
  if (register.active.entries.length) resumed.add(register.active.id);
  for (const sale of [incoming.active, ...incoming.parked]) {
    if (!sale.entries.length || completed.has(sale.id) || resumed.has(sale.id)) continue;
    resumed.add(sale.id);
    if (!register.active.entries.length) register.active = sale;
    else register.parked.push(sale);
  }
  return register;
}

// Receipt numbers can change on another device. Compare the original sale
// and the common ledger prefix before extending the local history.
export function mergeReceipt(existing, incoming) {
  const from = incoming.ledger ?? [];
  const to = existing.ledger ?? [];
  const common = Math.min(from.length, to.length);
  if (existing.created !== incoming.created || existing.total !== incoming.total ||
      JSON.stringify(existing.items) !== JSON.stringify(incoming.items) ||
      (incoming.customerId && existing.customerId && incoming.customerId !== existing.customerId) ||
      JSON.stringify(from.slice(0, common)) !== JSON.stringify(to.slice(0, common)) ||
      JSON.stringify(existing.payment ?? null) !== JSON.stringify(incoming.payment ?? null)) {
    throw new Error("backup-conflict");
  }
  if (from.length <= to.length && (!incoming.customerId || existing.customerId)) return existing;
  const combined = from.length > to.length ? { ...existing, ledger: from, paymentRefs: incoming.paymentRefs } : { ...existing };
  combined.customerId = existing.customerId ?? incoming.customerId;
  return combined;
}
