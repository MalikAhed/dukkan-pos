export const tenderMethods = new Set(["cash", "bank-of-palestine", "palpay", "jawwal-pay"]);

export function profileName(profile) {
  return profile.name || profile.phone || "زبون " + profile.id.slice(-6).toUpperCase();
}

export function balanceDue(receipt) {
  return Math.max(0, receiptState(receipt).balance);
}

export function receiptLines(receipt) {
  const returned = new Map();
  for (const event of receipt.ledger ?? []) {
    if (event.kind === "return" && event.lineIndex !== undefined) {
      returned.set(event.lineIndex, (returned.get(event.lineIndex) ?? 0) + event.quantity);
    }
  }
  return receipt.items.map((item, index) => {
    const returnedQuantity = returned.get(index) ?? 0;
    return { ...item, index, returnedQuantity, quantity: item.quantity - returnedQuantity };
  });
}

export function receiptState(receipt) {
  const payments = new Map();
  const refunds = [];
  const changePayments = [];
  let reduction = 0;
  let credit = "";
  let voided = false;
  if (receipt.payment) {
    payments.set("legacy", {
      id: "legacy",
      amount: receipt.total,
      method: receipt.payment.method,
      status: "confirmed",
      at: receipt.payment.receivedAt,
      reference: "",
    });
  }
  for (const event of receipt.ledger ?? []) {
    if (event.kind === "payment") payments.set(event.id, { ...event });
    if (event.kind === "verify") {
      const payment = payments.get(event.paymentId);
      Object.assign(payment, { status: "confirmed", reference: event.reference || payment.reference, at: event.at });
    }
    if (event.kind === "reject") payments.get(event.paymentId).status = "rejected";
    if (event.kind === "reverse") {
      const payment = payments.get(event.paymentId);
      payment.status = "reversed";
      payment.reversedAt = event.at;
    }
    if (event.kind === "correct") payments.get(event.paymentId).method = event.method;
    if (event.kind === "refund") refunds.push(event);
    if (event.kind === "change") changePayments.push(event);
    if (event.kind === "return") reduction += event.amount;
    if (event.kind === "credit") credit = event.label;
    if (event.kind === "void") voided = true;
  }
  const entries = [...payments.values()];
  const verified = entries.filter(payment => payment.status === "confirmed");
  const pending = entries.filter(payment => payment.status === "pending");
  const collected = verified.reduce((sum, payment) => sum + payment.amount, 0);
  const returned = refunds.reduce((sum, refund) => sum + refund.amount, 0);
  const total = voided ? 0 : receipt.total - reduction;
  const net = collected - returned;
  const changeHeld = verified.reduce((sum, payment) => sum + (payment.holdChange ? payment.tendered - payment.amount : 0), 0);
  const changeDue = changeHeld - changePayments.reduce((sum, payment) => sum + payment.amount, 0);
  return { entries, verified, pending, refunds, changePayments, changeDue, total, net, balance: total - net, credit, voided };
}

export function paymentReferenceKeys(state) {
  return state.entries
    .filter(payment => payment.status !== "rejected" && payment.reference)
    .map(payment => payment.method + ":" + payment.reference.normalize("NFKC").toUpperCase());
}

export function receiptAction(receipt, action, id, at, { replay = false } = {}) {
  const ledger = receipt.ledger ?? [];
  if (action.version !== undefined && action.version !== ledger.length) return { error: "changed" };
  const state = receiptState(receipt);
  if (state.voided) return { error: "voided" };
  const { kind, method, amount, paymentId } = action;
  if (!replay && state.pending.length && ["payment", "credit", "return"].includes(kind)) return { error: "pending" };
  const reason = String(action.reason ?? "").trim().slice(0, 160);
  const reference = String(action.reference ?? "").trim().slice(0, 80);
  const validAmount = Number.isSafeInteger(amount) && amount > 0;
  const validMethod = tenderMethods.has(method);
  const payment = state.entries.find(entry => entry.id === paymentId);
  let event;
  switch (kind) {
    case "payment": {
      const value = amount ?? state.balance;
      const status = action.status === "pending" ? "pending" : "confirmed";
      if (!validMethod || !Number.isSafeInteger(value) || value <= 0 || state.balance <= 0 ||
          (method === "cash" && (status === "pending" || value > state.balance)) ||
          (!replay && status === "pending" && value > state.balance)) return { error: "amount" };
      if (!replay && value > state.balance && !action.acceptExcess) return { error: "excess" };
      event = { kind, method, amount: value, status, reference: method === "cash" ? "" : reference };
      if (typeof action.repaymentId === "string" && /^[a-f0-9]{32}$/.test(action.repaymentId)) event.repaymentId = action.repaymentId;
      if (method === "cash" && Number.isSafeInteger(action.tendered) && action.tendered >= value) {
        event.tendered = action.tendered;
        if (action.holdChange && action.tendered > value) event.holdChange = true;
      }
      break;
    }
    case "verify":
      if (payment?.status !== "pending") return { error: "changed" };
      if (!replay && payment.amount > state.balance && !action.acceptExcess) return { error: "excess" };
      event = { kind, paymentId, reference };
      break;
    case "reject":
      if (payment?.status !== "pending") return { error: "changed" };
      event = { kind, paymentId };
      break;
    case "correct":
      if (payment?.status !== "confirmed" || payment.holdChange || !validMethod || method === payment.method || !reason) return { error: "invalid" };
      event = { kind, paymentId, method, reason };
      break;
    case "reverse":
      if (payment?.status !== "confirmed" || payment.holdChange || !reason) return { error: "invalid" };
      event = { kind, paymentId, reason };
      break;
    case "return": {
      if (!reason) return { error: "invalid" };
      if (action.lineIndex === undefined) {
        if (!validAmount || amount > state.total) return { error: "amount" };
        event = { kind, amount, reason };
        break;
      }
      const { lineIndex, quantity } = action;
      const item = receiptLines(receipt)[lineIndex];
      if (!item || !Number.isInteger(quantity) || quantity < 1 || quantity > item.quantity ||
          item.price * quantity > state.total) return { error: "amount" };
      event = { kind, amount: item.price * quantity, lineIndex, quantity, reason };
      break;
    }
    case "refund":
      if (!validAmount || amount > -state.balance || amount > state.net || !validMethod || !reason) return { error: "amount" };
      event = { kind, amount, method, reason };
      break;
    case "change":
      if (!validAmount || amount > state.changeDue || !validMethod) return { error: "amount" };
      event = { kind, amount, method };
      break;
    case "credit": {
      const label = String(action.label ?? "").trim().slice(0, 80);
      if (!label || state.balance <= 0 || (!replay && state.credit) ||
          (action.customerId && receipt.customerId && action.customerId !== receipt.customerId)) return { error: "invalid" };
      event = { kind, label };
      break;
    }
    case "void":
      if (state.net !== 0 || state.pending.length || state.changeDue || !reason) return { error: "invalid" };
      event = { kind, reason };
      break;
    default:
      return { error: "invalid" };
  }
  const updated = { ...receipt, ledger: [...ledger, { ...event, id, at }] };
  if (kind === "credit" && action.customerId) updated.customerId = action.customerId;
  const keys = paymentReferenceKeys(receiptState(updated));
  if (new Set(keys).size !== keys.length) return { error: "reference" };
  updated.paymentRefs = keys;
  return { receipt: updated };
}
