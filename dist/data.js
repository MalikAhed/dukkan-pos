import { profileName, receiptAction, receiptState, tenderMethods } from "./ledger.js";

const opening = new Promise((resolve, reject) => {
  const request = indexedDB.open("dukkan-pos", 5);
  request.onupgradeneeded = event => {
    const database = request.result;
    if (event.oldVersion < 1) {
      database.createObjectStore("products", { keyPath: "key" });
      database.createObjectStore("receipts", { keyPath: "id", autoIncrement: true });
    }
    const receipts = request.transaction.objectStore("receipts");
    if (event.oldVersion < 2) {
      database.createObjectStore("shop", { keyPath: "key" });
      receipts.createIndex("saleId", "saleId", { unique: true });
    }
    if (event.oldVersion < 3) receipts.createIndex("references", "paymentRefs", { unique: true, multiEntry: true });
    if (event.oldVersion < 4) request.transaction.objectStore("products").createIndex("aliases", "aliasKeys", { unique: true, multiEntry: true });
    const profiles = database.createObjectStore("profiles", { keyPath: "id" });
    receipts.createIndex("customer", "customerId");
    const history = receipts.openCursor();
    history.onsuccess = () => {
      const cursor = history.result;
      if (!cursor) return;
      const receipt = cursor.value;
      const profile = legacyProfile(receipt);
      if (profile) {
        profiles.put(profile);
        cursor.update({ ...receipt, customerId: profile.id });
      }
      cursor.continue();
    };
  };
  request.onsuccess = () => {
    request.result.onversionchange = () => request.result.close();
    resolve(request.result);
  };
  request.onerror = () => reject(request.error);
});

async function query(storeName, mode, operation) {
  const database = await opening;
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, mode);
    const request = operation(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(request.error ?? transaction.error);
  });
}

export const readProducts = () => query("products", "readonly", store => store.getAll());
export const readReceipts = () => query("receipts", "readonly", store => store.getAll());
export async function getProduct(key) {
  const product = await query("products", "readonly", store => store.get(key));
  return product?.barcode ? product : query("products", "readonly", store => store.index("aliases").get(key));
}

export function addSaleItem(items, sale, product) {
  const key = product.key ?? sale.nextManualKey--;
  const item = items.get(key);
  if (item && item.quantity >= 9999) return false;
  items.set(key, item ? { ...item, quantity: item.quantity + 1 } : { ...product, quantity: 1 });
  return true;
}

export async function saveProduct(product, edit, saleId) {
  const database = await opening;
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(saleId ? ["products", "shop"] : ["products"], "readwrite");
    const store = transaction.objectStore("products");
    const aliases = store.index("aliases");
    const checks = [product.key, ...(product.aliasKeys ?? [])].flatMap(key => [store.getKey(key), aliases.getKey(key)]);
    const shop = saleId && transaction.objectStore("shop");
    const activeRegister = shop && shop.get("register");
    let remaining = checks.length + Number(Boolean(shop));
    let failure;
    function writeProduct() {
      if (--remaining) return;
      if (shop) {
        const register = activeRegister.result;
        if (register?.active.id !== saleId) {
          failure = new DOMException("Sale changed", "SaleChangedError");
          transaction.abort();
          return;
        }
        const items = new Map(register.active.entries);
        if (!addSaleItem(items, register.active, product)) {
          failure = new Error("Sale quantity limit");
          transaction.abort();
          return;
        }
        register.active.entries = [...items];
        register.version++;
        shop.put(register);
      }
      if (edit) store.put(product);
      else store.add(product);
    }
    if (activeRegister) activeRegister.onsuccess = writeProduct;
    for (const check of checks) check.onsuccess = () => {
      if (check.result !== undefined && check.result !== product.key) {
        failure = new DOMException("Barcode already registered", "ConstraintError");
        transaction.abort();
      } else writeProduct();
    };
    transaction.oncomplete = () => resolve(activeRegister?.result);
    transaction.onabort = () => reject(failure ?? transaction.error);
  });
}
export const saveReceipt = receipt => query("receipts", "readwrite", store => store.add(receipt));
export const getShopRecord = key => query("shop", "readonly", store => store.get(key));
export const changeShopRecord = (key, change) => query("shop", "readwrite", store => {
  const request = store.get(key);
  request.onsuccess = () => store.put(change(request.result));
  return request;
});

function newId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, "0")).join("");
}

export const newUncodedProductKey = () => "product-" + newId();

function profileDetails(details) {
  return {
    name: westernDigits(String(details.name ?? "")).trim().slice(0, 80),
    phone: westernDigits(String(details.phone ?? "")).trim().slice(0, 40),
  };
}

export function customerPhoneKey(value) {
  const phone = westernDigits(value.trim());
  if (!/^\+?[\d\s().-]+$/.test(phone)) return "";
  const digits = phone.replace(/\D/g, "").replace(/^00(?=\d)/, "");
  return digits.replace(/^(?:9700?|0)(?=[2-9]\d{7,8}$)/, "");
}

export function completeCustomer(profile) {
  return Boolean(profile?.name?.trim() && customerPhoneKey(profile.phone ?? ""));
}

function resolveCustomer(store, details, done) {
  if (details.id && details.name === undefined) {
    const request = store.get(details.id);
    request.onsuccess = () => {
      const profile = request.result;
      done(completeCustomer(profile) ? { profile } : { error: profile ? "identity" : "missing" });
    };
    return;
  }

  const fields = profileDetails(details);
  if (!completeCustomer(fields)) {
    done({ error: "identity" });
    return;
  }
  const request = store.getAll();
  request.onsuccess = () => {
    const existing = details.id && request.result.find(profile => profile.id === details.id);
    if (details.id && !existing) {
      done({ error: "missing" });
      return;
    }
    const phone = customerPhoneKey(fields.phone);
    if (!existing || customerPhoneKey(existing.phone) !== phone) {
      const matches = request.result.filter(profile => customerPhoneKey(profile.phone) === phone);
      if (matches.length) {
        done({ error: "phone", matches: matches.map(profile => profile.id) });
        return;
      }
    }
    done({ profile: { ...(existing || { id: newId(), created: Date.now() }), ...fields }, changed: true });
  };
}

function legacyProfile(receipt) {
  if (receipt.customerId) return;
  const name = receiptState(receipt).credit;
  if (!name) return;
  const id = "legacy-" + (receipt.saleId ?? (receipt.sourceNumber ?? receipt.id) + "-" + receipt.created);
  return { id, name, phone: "", created: receipt.created };
}

export const readProfiles = () => query("profiles", "readonly", store => store.getAll());

export function saveCustomer(details) {
  return customerTransaction((profiles, receipts, done) => {
    resolveCustomer(profiles, details, result => {
      if (result.changed) profiles.put(result.profile);
      done(result);
    });
  });
}

async function customerTransaction(work) {
  const database = await opening;
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(["profiles", "receipts"], "readwrite");
    let result;
    work(transaction.objectStore("profiles"), transaction.objectStore("receipts"), value => { result = value; });
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function assignDebt(receiptId, version, customer) {
  return customerTransaction((profiles, receipts, done) => {
    const request = receipts.get(receiptId);
    request.onsuccess = () => {
      const receipt = request.result;
      if (!receipt || (receipt.customerId && receipt.customerId !== customer.id) || version !== (receipt.ledger?.length ?? 0)) {
        done({ error: "changed" });
        return;
      }
      resolveCustomer(profiles, customer, ({ profile, changed, ...failure }) => {
        if (!profile) {
          done(failure);
          return;
        }
        const result = receiptAction(receipt, { kind: "credit", label: profileName(profile), customerId: profile.id }, newId(), Date.now());
        if (!result.receipt) {
          done(result);
          return;
        }
        if (changed) profiles.put(profile);
        receipts.put(result.receipt);
        done({ receipt: result.receipt, profile });
      });
    };
  });
}

export function repayDebt(customerId, { amount, balance, method, reference }) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || !tenderMethods.has(method)) {
    return Promise.resolve({ error: "amount" });
  }
  return customerTransaction((profiles, receipts, done) => {
    const owned = receipts.index("customer").getAll(customerId);
    owned.onsuccess = () => {
      const open = owned.result.flatMap(receipt => {
        const { credit, balance } = receiptState(receipt);
        return credit && balance > 0 ? [{ receipt, due: balance }] : [];
      })
        .sort((a, b) => a.receipt.created - b.receipt.created || a.receipt.id - b.receipt.id);
      const due = open.reduce((sum, entry) => sum + entry.due, 0);
      if (due !== balance || amount > due) {
        done({ error: due !== balance ? "changed" : "amount" });
        return;
      }
      const at = Date.now();
      const repaymentId = newId();
      const updated = [];
      let remaining = amount;
      for (const entry of open) {
        const applied = Math.min(remaining, entry.due);
        const result = receiptAction(entry.receipt, {
          kind: "payment", status: "confirmed", method, amount: applied, repaymentId,
          reference: updated.length ? "" : reference,
        }, newId(), at);
        if (!result.receipt) {
          done(result);
          return;
        }
        updated.push(result.receipt);
        remaining -= applied;
        if (!remaining) break;
      }
      // The unique transfer-reference index can abort all allocations together.
      for (const receipt of updated) receipts.put(receipt);
      done({ receipts: updated });
    };
  });
}

const newSale = () => ({
  id: newId(),
  nextManualKey: -1,
  entries: [],
});

export async function updateRegister(change, checkout = false) {
  const database = await opening;
  const stores = checkout ? ["shop", "receipts", "profiles"] : ["shop"];
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(stores, "readwrite");
    const store = transaction.objectStore("shop");
    const request = store.get("register");
    let register;
    let result;
    function finish(value, changed = Boolean(value)) {
      result = value;
      if (changed || !request.result) {
        register.version++;
        store.put(register);
      }
    }
    request.onsuccess = () => {
      register = request.result ?? { key: "register", version: 0, active: newSale(), parked: [] };
      if (checkout) change(register, transaction, finish);
      else finish(change(register));
    };
    transaction.oncomplete = () => resolve({ register, result });
    transaction.onabort = () => reject(transaction.error);
  });
}

export const readRegister = () => updateRegister(() => undefined);

export function parkRegister(saleId, resumeId) {
  return updateRegister(register => {
    if (register.active.id !== saleId) return;
    const index = register.parked.findIndex(sale => sale.id === resumeId);
    if (resumeId && index < 0) return;
    if (!resumeId && !register.active.entries.length) return;
    const next = resumeId ? register.parked.splice(index, 1)[0] : newSale();
    if (register.active.entries.length) register.parked.unshift(register.active);
    register.active = next;
    return true;
  });
}

export function finishRegister(saleId, version, customer) {
  return updateRegister((register, transaction, finish) => {
    if (register.active.id !== saleId || register.version !== version || !register.active.entries.length) {
      finish({ error: "changed" }, false);
      return;
    }
    const profiles = transaction.objectStore("profiles");
    resolveCustomer(profiles, customer, ({ profile, changed, ...failure }) => {
      if (!profile) {
        finish(failure, false);
        return;
      }
      const items = register.active.entries.map(([, item]) => item);
      const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const receipt = { saleId, customerId: profile.id, items, created: Date.now(), total };
      if (changed) profiles.put(profile);
      const request = transaction.objectStore("receipts").add(receipt);
      request.onsuccess = () => {
        receipt.id = request.result;
        register.active = newSale();
        finish({ receipt, profile, changed });
      };
    });
  }, true);
}

const snapshotStores = ["products", "receipts", "shop", "profiles"];

function snapshotTransaction(database, mode, handle) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(snapshotStores, mode);
    const lists = {};
    let result;
    let failure;
    for (const name of snapshotStores) {
      const request = transaction.objectStore(name).getAll();
      request.onsuccess = () => {
        lists[name] = request.result;
        if (Object.keys(lists).length !== snapshotStores.length) return;
        try {
          result = handle(lists, transaction);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
    }
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(failure ?? transaction.error);
  });
}

export async function exportShop() {
  return snapshotTransaction(await opening, "readonly", lists => lists);
}

function receiptIdentity(receipt) {
  return receipt.saleId ?? JSON.stringify([receipt.sourceNumber ?? receipt.id, receipt.created, receipt.total, receipt.items]);
}

export async function restoreShop(backup) {
  return snapshotTransaction(await opening, "readwrite", (lists, transaction) => {
    const productStore = transaction.objectStore("products");
    const knownProducts = new Set(lists.products.map(product => product.key));
    const occupied = new Set(lists.products.flatMap(product => [product.key, ...(product.aliasKeys ?? [])]));
    for (const product of backup.products) {
      if (knownProducts.has(product.key)) continue;
      const keys = [product.key, ...(product.aliasKeys ?? [])];
      if (keys.some(key => occupied.has(key))) throw new Error("barcode-conflict");
      productStore.add(product);
      keys.forEach(key => occupied.add(key));
    }

    const receiptStore = transaction.objectStore("receipts");
    const profileStore = transaction.objectStore("profiles");
    const knownProfiles = new Set(lists.profiles.map(profile => profile.id));
    const includeProfile = profile => {
      if (knownProfiles.has(profile.id)) return;
      profileStore.add(profile);
      knownProfiles.add(profile.id);
    };
    for (const profile of backup.profiles ?? []) includeProfile(profile);
    const knownReceipts = new Map(lists.receipts.map(receipt => [receiptIdentity(receipt), receipt]));
    for (const original of backup.receipts) {
      const profile = legacyProfile(original);
      if (profile) includeProfile(profile);
      const incoming = profile ? { ...original, customerId: profile.id } : original;
      const identity = receiptIdentity(incoming);
      const existing = knownReceipts.get(identity);
      if (existing) {
        const from = incoming.ledger ?? [];
        const to = existing.ledger ?? [];
        const common = Math.min(from.length, to.length);
        if ((incoming.customerId && existing.customerId && incoming.customerId !== existing.customerId) ||
            JSON.stringify(from.slice(0, common)) !== JSON.stringify(to.slice(0, common)) ||
            JSON.stringify(existing.payment ?? null) !== JSON.stringify(incoming.payment ?? null)) {
          throw new Error("backup-conflict");
        }
        const combined = from.length > to.length ? { ...existing, ledger: from, paymentRefs: incoming.paymentRefs } : { ...existing };
        combined.customerId = existing.customerId ?? incoming.customerId;
        if (from.length > to.length || combined.customerId !== existing.customerId) receiptStore.put(combined);
        continue;
      }
      const { id, ...receipt } = incoming;
      receiptStore.add({ ...receipt, sourceNumber: receipt.sourceNumber ?? id });
      knownReceipts.set(identity, incoming);
    }

    const shopStore = transaction.objectStore("shop");
    const knownShop = new Map(lists.shop.map(record => [record.key, record]));
    for (const record of backup.shop) {
      const current = knownShop.get(record.key);
      if (record.key !== "register") {
        if (!current) shopStore.add(record);
        continue;
      }
      const pastSales = new Set([...lists.receipts, ...backup.receipts].map(receipt => receipt.saleId));
      const register = current ?? { key: "register", version: 0, active: newSale(), parked: [] };
      const resumed = new Set([register.active.id, ...register.parked.map(sale => sale.id)]);
      for (const sale of [record.active, ...record.parked]) {
        if (!sale.entries.length || pastSales.has(sale.id) || resumed.has(sale.id)) continue;
        resumed.add(sale.id);
        if (!register.active.entries.length) register.active = sale;
        else register.parked.push(sale);
      }
      register.version++;
      shopStore.put(register);
    }
  });
}

export async function recordReceiptEvent(id, action) {
  const database = await opening;
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("receipts", "readwrite");
    const store = transaction.objectStore("receipts");
    const request = store.get(id);
    let receipt;
    let result;
    request.onsuccess = () => {
      receipt = request.result;
      if (!receipt) return;
      const at = Date.now();
      result = receiptAction(receipt, action, newId(), at);
      if (result.receipt && action.kind === "return" && action.refundMethod) {
        const { balance } = receiptState(result.receipt);
        if (balance < 0) {
          result = receiptAction(result.receipt, {
            kind: "refund", amount: Math.min(-balance, result.receipt.ledger.at(-1).amount), method: action.refundMethod, reason: action.reason,
          }, newId(), at);
        }
      }
      if (result.receipt) store.put(result.receipt);
    };
    transaction.oncomplete = () => resolve({ receipt: result?.receipt ?? receipt, recorded: Boolean(result?.receipt), error: result?.error });
    transaction.onabort = () => reject(transaction.error);
  });
}

export function westernDigits(value) {
  return value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
}

export function productKey(barcode) {
  // UPC-A and EAN-13 with a leading zero can represent the same printed symbol.
  return /^\d{12}$/.test(barcode) ? "0" + barcode : barcode;
}

export function parsePrice(value) {
  const cleaned = westernDigits(value.trim()).replace(/[٫,]/g, ".");
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}
