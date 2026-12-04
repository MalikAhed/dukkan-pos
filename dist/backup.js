import { paymentReferenceKeys, receiptAction, receiptState, tenderMethods } from "./ledger.js";
import { productKey } from "./data.js";

const utf8 = new TextEncoder();
const decode = new TextDecoder();
const format = "dukkan-encrypted-backup-1";
const validMoney = value => Number.isSafeInteger(value) && value >= 0;
const validText = (value, max) => typeof value === "string" && value.length <= max;
const toBase64 = bytes => {
  let encoded = "";
  for (let i = 0; i < bytes.length; i += 8192) encoded += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(encoded);
};
const fromBase64 = value => Uint8Array.from(atob(value), character => character.charCodeAt(0));

async function deriveKey(password, salt) {
  const material = await crypto.subtle.importKey("raw", utf8.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
}

export async function encryptBackup(snapshot, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, utf8.encode(JSON.stringify(snapshot)));
  return JSON.stringify({ format, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(ciphertext)) });
}

function validItem(item) {
  return item && validText(item.name, 100) && validMoney(item.price) &&
    Number.isSafeInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 9999;
}

function validSale(sale) {
  return sale && validText(sale.id, 80) && Number.isSafeInteger(sale.nextManualKey) && sale.nextManualKey < 0 &&
    Array.isArray(sale.entries) && sale.entries.every(entry => Array.isArray(entry) && entry.length === 2 &&
      (typeof entry[0] === "string" || Number.isSafeInteger(entry[0])) && validItem(entry[1]));
}

function checkSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.products) || !Array.isArray(snapshot.receipts) || !Array.isArray(snapshot.shop)) {
    throw new Error("Invalid backup");
  }
  const profileIds = new Set();
  if (snapshot.profiles !== undefined) {
    if (!Array.isArray(snapshot.profiles)) throw new Error("Invalid profiles");
    for (const profile of snapshot.profiles) {
      if (!profile || !validText(profile.id, 80) || !profile.id || profileIds.has(profile.id) || !validText(profile.name, 80) ||
          !validText(profile.phone, 40) || !validMoney(profile.created)) throw new Error("Invalid profile");
      profileIds.add(profile.id);
    }
  }
  for (const product of snapshot.products) {
    if (!product || !validText(product.name, 100) || !validText(product.key, 120) ||
        !validText(product.barcode, 120) || !validMoney(product.price)) throw new Error("Invalid product");
    if (product.aliases !== undefined && (!Array.isArray(product.aliases) || product.aliases.some(code => !validText(code, 120)))) {
      throw new Error("Invalid barcode");
    }
    product.aliasKeys = [...new Set((product.aliases ?? []).map(productKey))].filter(key => key !== product.key);
  }
  for (const receipt of snapshot.receipts) {
    if (!receipt || !Number.isSafeInteger(receipt.id) || !validMoney(receipt.created) || !validMoney(receipt.total) ||
        !Array.isArray(receipt.items) || !receipt.items.length || !receipt.items.every(validItem) ||
        receipt.total !== receipt.items.reduce((sum, item) => sum + item.price * item.quantity, 0)) throw new Error("Invalid bill");
    if (receipt.customerId && !profileIds.has(receipt.customerId)) throw new Error("Unknown customer");
    if (receipt.payment && (!tenderMethods.has(receipt.payment.method) ||
        !validMoney(receipt.payment.receivedAt))) throw new Error("Invalid payment");
    const ledger = receipt.ledger ?? [];
    if (!Array.isArray(ledger)) throw new Error("Invalid bill history");
    let current = { ...receipt, ledger: [] };
    const ids = new Set();
    for (const event of ledger) {
      if (!event || !event.id || ids.has(event.id) || !validMoney(event.at)) throw new Error("Invalid entry");
      ids.add(event.id);
      const result = receiptAction(current, event, event.id, event.at, { replay: true });
      if (!result.receipt) throw new Error("Invalid entry");
      current = result.receipt;
    }
    receipt.paymentRefs = paymentReferenceKeys(receiptState(current));
  }
  for (const record of snapshot.shop) {
    if (record?.key === "register" && validSale(record.active) && Array.isArray(record.parked) &&
        record.parked.every(validSale)) continue;
    if (/^shift:\d{4}-\d{2}-\d{2}$/.test(record?.key) && validMoney(record.opening) &&
        (record.counted === null || validMoney(record.counted)) && Array.isArray(record.movements) &&
        record.movements.every(movement => movement && validMoney(movement.amount) &&
          tenderMethods.has(movement.method) && ["in", "out", "fee"].includes(movement.kind))) continue;
    throw new Error("Invalid shop record");
  }
  return snapshot;
}

export async function decryptBackup(text, password) {
  const envelope = JSON.parse(text);
  if (envelope?.format !== format) throw new Error("Invalid backup");
  const salt = fromBase64(envelope.salt);
  const iv = fromBase64(envelope.iv);
  if (salt.byteLength !== 16 || iv.byteLength !== 12) throw new Error("Invalid backup");
  const key = await deriveKey(password, salt);
  const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, fromBase64(envelope.data));
  return checkSnapshot(JSON.parse(decode.decode(data)));
}

export function downloadFile(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
