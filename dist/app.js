import { CameraScanner, warmBarcodeReader } from "./scanner.js";
import { readProducts, readReceipts, getProduct, saveProduct, addSaleItem, newUncodedProductKey, readRegister, updateRegister, parkRegister, finishRegister, recordReceiptEvent, readProfiles, saveCustomer, completeCustomer, customerPhoneKey, assignDebt, repayDebt, exportShop, restoreShop, getShopRecord, changeShopRecord, westernDigits, productKey, parsePrice } from "./data.js";
import { balanceDue, profileName, receiptLines, receiptState } from "./ledger.js";
import { encryptBackup, decryptBackup, downloadFile } from "./backup.js";

const icons = {
  brand: '<path d="M8 4H4v4m12-4h4v4m0 8v4h-4M4 16v4h4M8 9v6m4-6v6m4-6v6"/>',
  cart: '<path d="M2 3h3l3 13h11l3-10H6m1 5h13m-9-5 1 10m5-10-1 10"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
  box: '<path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9L12 3ZM3.5 7.5 12 12l8.5-4.5M12 12v9M8 5.1l8.5 4.6"/>',
  receipt: '<path d="M5 3l2.3 1.4L9.7 3 12 4.4 14.3 3l2.4 1.4L19 3v18l-2.3-1.4-2.4 1.4-2.3-1.4-2.3 1.4-2.4-1.4L5 21V3Zm4 6h6m-6 4h6"/>',
  scan: '<path d="M8 4H5a1 1 0 0 0-1 1v3m12-4h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3m-8 0H5a1 1 0 0 1-1-1v-3m4-6v4m4-4v4m4-4v4"/>',
  camera: '<path d="M7 7l1.6-3h6.8L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h3Z"/><circle cx="12" cy="12.5" r="3"/>',
  "camera-switch": '<path d="M5 7h4l1-2h4l1 2h4a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><path d="M8 12h8m-2-2 2 2-2 2m2 2H8m2-2-2 2 2 2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="m14.5 5.5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/>',
  back: '<path d="m9 6 6 6-6 6"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  trash: '<path d="M4 7h16m-14 0 1 13h10l1-13M9 7V4h6v3m-4 4v5m2-5v5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  "paid-receipt": '<path d="M5 3l2.3 1.4L9.7 3 12 4.4 14.3 3l2.4 1.4L19 3v18l-2.3-1.4-2.4 1.4-2.3-1.4-2.3 1.4-2.4-1.4L5 21V3Zm4 9 2 2 4-4"/>',
  cash: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M7 12h.01m9.99 0h.01"/>',
  debt: '<path d="M11 18H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4M6 11.5h3"/><circle cx="17" cy="16.5" r="4.5"/><path d="M17 14v2.5l1.5 1"/>',
  person: '<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',
  statistics: '<path d="M4 4v16h16M8 16v-4m4 4V8m4 8v-6"/>',
  more: '<path d="M5 12h.01m6.99 0h.01m6.99 0h.01" stroke-width="3"/>',
  bolt: '<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>',
};

const $ = (selector, root = document) => root.querySelector(selector);
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const hydrate = root => root.querySelectorAll("[data-icon]").forEach(node => { node.innerHTML = icon(node.dataset.icon); });
const escape = value => String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const displayText = value => escape(westernDigits(value));
const numbers = new Intl.NumberFormat("ar-PS", { numberingSystem: "latn" });
const decimals = new Intl.NumberFormat("ar-PS", { numberingSystem: "latn", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("ar-PS", { dateStyle: "medium", timeStyle: "short", numberingSystem: "latn" });
const gazaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Gaza", year: "numeric", month: "2-digit", day: "2-digit" });
const businessDay = timestamp => {
  const parts = Object.fromEntries(gazaDate.formatToParts(timestamp).map(part => [part.type, part.value]));
  return [parts.year, parts.month, parts.day].join("-");
};
const money = cents => `<bdi class="money"><span class="currency">₪</span>${decimals.format(cents / 100)}</bdi>`;
const receiptNumber = id => "#" + String(id).padStart(4, "0");
const empty = message => `<p class="empty">${message}</p>`;

const paymentMethods = new Map([
  ["cash", { name: "نقداً" }],
  ["bank-of-palestine", { name: "بنك فلسطين", logo: "bank-of-palestine.png" }],
  ["palpay", { name: "بال باي", logo: "palpay.svg" }],
  ["jawwal-pay", { name: "جوال باي", logo: "jawwal-pay.png" }],
]);

let view = "sale";
const pageSize = 50;
let productLimit = pageSize;
let receiptLimit = pageSize;
let products = [];
let receipts = [];
let profiles = new Map();
let selectedProfile;
let productCameraRequested = false;
let saving = false;
let toastTimer;
let audio;
let scanSound;
let cart = new Map();
let register;
const channels = globalThis.BroadcastChannel ? new BroadcastChannel("dukkan-data") : null;
const dialog = $("#receipt-dialog");
const productDialog = $("#products-scanner");
const manualItemDialog = $("#manual-item-dialog");
const manualItemToggle = $("#manual-item-toggle");
const manualItemForm = $("#manual-item-form");
const manualItemError = $(".form-error", manualItemForm);
const paymentFilter = $("#payment-filter");
const receiptSearch = $("#receipt-search");
const recentTabs = [...document.querySelectorAll(".recent-tabs [role=tab]")];

function notify(message, error = false) {
  clearTimeout(toastTimer);
  const toast = $("#toast");
  toast.textContent = westernDigits(message);
  toast.hidden = false;
  toast.classList.toggle("error", error);
  toastTimer = setTimeout(() => { toast.hidden = true; }, error ? 5200 : 3000);
}

function primeSound() {
  try {
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (Audio) {
      audio ??= new Audio();
      if (audio.state === "suspended") audio.resume().catch(() => {});
      scanSound ??= fetch(new URL("./audio/store-scanner-beep-sound-effect.mp3", import.meta.url)).then(response => {
        if (!response.ok) return null;
        return response.arrayBuffer().then(buffer => audio.decodeAudioData(buffer));
      }).catch(() => null);
    }
  } catch {}
}

async function scanFeedback() {
  navigator.vibrate?.(35);
  const sound = await scanSound;
  if (!sound || audio.state !== "running") return;
  const player = audio.createBufferSource();
  player.buffer = sound;
  player.connect(audio.destination);
  player.start();
}

function searchText(text) {
  return westernDigits(text.trim()).normalize("NFKC").replace(/[أإآٱ]/g, "ا").replace(/\p{M}|ـ/gu, "").toLocaleLowerCase("ar");
}

function matches(product, query) {
  const term = searchText(query);
  return [product.name, product.barcode, ...(product.aliases ?? [])].some(value => searchText(value).includes(term));
}

function refreshProducts() {
  return readProducts().then(records => {
    products = records.sort((a, b) => a.name.localeCompare(b.name, "ar"));
    if (view === "products") renderProducts();
    if (view === "sale") renderSaleSearch();
    if (view === "statistics") renderOverview();
  }).catch(() => { notify("تعذّر فتح دليل المنتجات على هذا الجهاز.", true); });
}

function refreshReceipts() {
  return readReceipts().then(records => {
    receipts = records.reverse();
    renderReceipts();
  }).catch(() => { notify("تعذّر فتح سجل الفواتير على هذا الجهاز.", true); });
}

function refreshProfiles() {
  return readProfiles().then(records => {
    records.sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
    profiles = new Map(records.map((profile, index) => [profile.id, { ...profile, tone: index % 8 }]));
    renderReceipts();
  }).catch(() => { notify("تعذّر فتح حسابات الديون.", true); });
}

function showView(next) {
  if (next === view) return;
  if (manualItemDialog.open) manualItemDialog.close();
  if (productDialog.open) productDialog.close();
  // Release potentially large tables when leaving a screen. Keep filters
  // and selection in their controls so returning can use the newest data.
  if (view === "products") $("#product-list").replaceChildren();
  if (view === "receipts") $("#receipt-list").replaceChildren();
  if (view === "debts") {
    $("#debt-list").replaceChildren();
    $("#debt-profile").replaceChildren();
  }
  view = next;
  productLimit = receiptLimit = pageSize;
  if (view === "products") renderProducts();
  if (view === "sale") renderSaleSearch();
  renderReceipts();
  saleScanner.close();
  productScanner.close();
  for (const name of ["sale", "products", "receipts", "debts", "statistics", "accounts"]) $("#"+name+"-view").hidden = name !== next;
  document.querySelectorAll(".nav [data-view]").forEach(button => {
    if (button.dataset.view === next) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (next === "statistics" || next === "accounts") $("#nav-more").setAttribute("aria-current", "page");
  else $("#nav-more").removeAttribute("aria-current");
  window.scrollTo(0, 0);
  startVisibleCamera();
}

function renderCart() {
  const items = [...cart.values()];
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const lines = $("#cart-items");
  const focus = lines.contains(document.activeElement) ? document.activeElement.dataset.step : null;
  const focusRow = focus ? Number(document.activeElement.closest("[data-row]").dataset.row) : -1;
  $("#cart-count").textContent = `${numbers.format(quantity)} قطعة`;
  $("#cart-count").hidden = !quantity;
  $("#cart-total").innerHTML = money(total);
  $("#checkout").disabled = !items.length || saving || manualItemDialog.open;
  $("#checkout-label").textContent = saving ? "جارٍ الحفظ" : "متابعة للدفع";
  $("#clear-cart").disabled = !items.length || saving;
  $("#clear-cart").hidden = !items.length;
  manualItemToggle.disabled = saving || !register;
  const parked = register?.parked.length ?? 0;
  $("#park-cart").hidden = !items.length;
  $("#park-cart").disabled = saving || manualItemDialog.open;
  $("#parked-carts").hidden = !parked;
  $("#parked-carts").disabled = saving || manualItemDialog.open;
  $("#parked-carts").textContent = `السلات المعلّقة (${numbers.format(parked)})`;
  $("#cart-drafts").hidden = !items.length && !parked;
  lines.innerHTML = items.length ? items.map((item, index) => `
    <div class="cart-item" data-row="${index}">
      <div class="item-info"><button class="item-price-button" data-edit-price="${index}" aria-label="تعديل سعر ${displayText(item.name)}" ${saving ? "disabled" : ""}><span>${displayText(item.name)}</span>${icon("edit")}</button><span>${item.grams ? numbers.format(item.grams) + " غ · " + money(item.kilo) + " / كغ" : money(item.price) + " للوحدة"}</span></div>
      <div class="stepper">
        <button data-step="1" aria-label="زيادة كمية ${displayText(item.name)}" ${saving ? "disabled" : ""}>${icon("plus")}</button>
        <span>${numbers.format(item.quantity)}</span>
        <button data-step="-1" class="${item.quantity === 1 ? "danger" : ""}" aria-label="${item.quantity === 1 ? "إزالة" : "تقليل كمية"} ${displayText(item.name)}" ${saving ? "disabled" : ""}>${icon(item.quantity === 1 ? "trash" : "minus")}</button>
      </div>
      <div class="item-sum">${money(item.price * item.quantity)}</div>
    </div>`).join("") : empty("السلة فارغة");
  if (focus && !saving) $("[data-row='" + Math.min(focusRow, items.length - 1) + "'] [data-step='" + focus + "']", lines)?.focus();
}

function applyRegister(next) {
  if (register && next.version < register.version) return;
  register = next;
  cart = new Map(next.active.entries);
  renderCart();
}

async function refreshRegister() {
  try {
    const response = await readRegister();
    applyRegister(response.register);
  } catch {
    notify("تعذّر فتح السلة المحفوظة.", true);
  }
}

async function editCart(edit) {
  if (!register && !saving) await refreshRegister();
  if (saving || !register) return false;
  const saleId = register.active.id;
  try {
    const response = await updateRegister(state => {
      if (state.active.id !== saleId) return;
      const items = new Map(state.active.entries);
      const changed = edit(items, state.active);
      if (!changed) return;
      state.active.entries = [...items];
      return true;
    });
    applyRegister(response.register);
    if (response.result) channels?.postMessage("register");
    else if (response.register.active.id !== saleId) notify("تغيرت السلة. أعد المحاولة.", true);
    return Boolean(response.result);
  } catch {
    notify("تعذّر حفظ تغيير السلة. أعد المحاولة.", true);
    return false;
  }
}

async function addToCart(product) {
  const added = await editCart((items, sale) => {
    if (addSaleItem(items, sale, product)) return true;
    notify("بلغت الكمية الحد الأقصى لهذا المنتج.", true);
    return false;
  });
  if (added) notify("أُضيف إلى السلة · " + product.name);
  return added;
}

function setManualItemOpen(open) {
  if (manualItemDialog.open === open) return;
  if (open) {
    manualItemDialog.showModal();
    manualItemForm.elements.price.focus();
  } else manualItemDialog.close();
  manualItemError.hidden = true;
  saleScanner.updatePause();
  renderCart();
}

function measuredItem() {
  const fields = manualItemForm.elements;
  const tare = fields.tare.value.trim();
  if (!/^\d{1,8}$/.test(fields.grams.value) || (tare && !/^\d{1,8}$/.test(tare))) return;
  const grams = Number(fields.grams.value) - Number(tare);
  const kilo = parsePrice(fields.kilo.value);
  if (grams <= 0 || kilo === null) return;
  const price = Math.round(grams * kilo / 1000);
  if (Number.isSafeInteger(price) && price <= 9999999999) return { grams, kilo, price };
}

function updateWeightFields() {
  const fields = manualItemForm.elements;
  const weighed = fields.weighed.checked;
  const weightFields = $(".weighed-fields", manualItemForm);
  weightFields.hidden = !weighed;
  fields.price.closest(".field").hidden = weighed;
  fields.price.disabled = weighed;
  $("#save-manual-product").hidden = weighed;
  fields.grams.required = fields.kilo.required = weighed;
  const item = weighed ? measuredItem() : null;
  $("output", weightFields).textContent = item ? decimals.format(item.price / 100) + " ₪" : "";
}

function renderProducts() {
  $("#product-count").textContent = `${numbers.format(products.length)} منتج`;
  $("#product-count").hidden = !products.length;
  const query = $("#product-filter").value;
  const filtered = query ? products.filter(product => matches(product, query)) : products;
  const records = filtered.slice(0, productLimit);
  $("#more-products").parentElement.hidden = records.length >= filtered.length;
  $("#product-list").innerHTML = records.length ? `
    <div class="table-wrap"><table><thead><tr><th>المنتج</th><th>السعر</th><th>الإجراء</th></tr></thead>
    <tbody>${records.map(product => `<tr><td><strong dir="auto">${displayText(product.name)}</strong>${product.barcode ? `<br><bdi class="barcode-text">${displayText(product.barcode)}</bdi>` : ""}</td>
    <td>${money(product.price)}</td><td><button class="button soft compact" data-edit="${escape(product.key)}">${icon("edit")}تعديل</button></td></tr>`).join("")}</tbody></table></div>` :
    empty(query ? "لا توجد نتائج" : "لا توجد منتجات");
}

function renderSaleSearch() {
  const input = $("#sale-scanner .sale-filter");
  const results = $("#sale-scanner .sale-results");
  const query = input.value.trim();
  results.hidden = !query;
  if (!query) return;
  const found = products.filter(product => matches(product, query)).slice(0, 8);
  results.innerHTML = found.length ? found.map(product => `<button type="button" data-add="${escape(product.key)}"><span class="result-name" dir="auto">${displayText(product.name)}</span>${money(product.price)}${icon("plus")}</button>`).join("") : "<p>لا توجد نتائج</p>";
}

const methodName = method => paymentMethods.get(method)?.name ?? "تم الدفع";
const methodOptions = () => [...paymentMethods].map(([method, { name }]) => `<option value="${method}">${name}</option>`).join("");

const pendingTransferHelp = "في حوالة بانتظار التحقق. أكّد استلامها أو ألغِها قبل تسجيل دفعة أخرى.";

function receiptPayment(receipt, state = receiptState(receipt), inDetails = false) {
  if (state.voided) return '<span class="payment-method">ملغاة</span>';
  if (state.pending.length) return inDetails ? `<p class="action-note">${pendingTransferHelp}</p>` :
    `<button class="button soft compact" data-receipt="${receipt.id}">${icon("clock")}مراجعة الحوالة</button>`;
  if (state.balance < 0) return '<span class="payment-method">مبلغ زائد</span>';
  if (state.balance === 0) {
    const names = [...new Set(state.verified.map(payment => methodName(payment.method)))];
    return `<span class="payment-method">${icon("check")}${state.changeDue ? "باقٍ للزبون" : names.length > 1 ? "دفع مختلط" : names[0] ?? "تم الدفع"}</span>`;
  }
  if (state.credit && receipt.customerId) {
    return `<button class="button quiet compact debt-receipt-link" data-debt-account="${escape(receipt.customerId)}">${icon("debt")}دين</button>`;
  }
  const status = state.net ? "مدفوع جزئياً" : "";
  return `<div class="payment-cell">${status ? `<span class="count">${status}</span>` : ""}<button class="button soft compact payment-button" data-open-payment="${receipt.id}">${icon("cash")}الدفع</button></div>`;
}

function receiptsTable(records, emptyMessage = "لا توجد فواتير") {
  if (!records.length) return empty(emptyMessage);
  return `<div class="table-wrap"><table><thead><tr><th>الفاتورة</th><th>التاريخ</th><th>الإجمالي</th><th>الدفع</th></tr></thead><tbody>
  ${records.map(receipt => {
    const profile = profiles.get(receipt.customerId);
    return `<tr><td><button class="button soft compact" data-receipt="${receipt.id}" aria-label="عرض الفاتورة ${receiptNumber(receipt.id)}"><bdi class="receipt-number">${receiptNumber(receipt.id)}</bdi></button>${profile ? `<div class="count receipt-customer">${profileTitle(profile)}</div>` : ""}</td><td class="receipt-time">${date.format(receipt.created)}</td><td>${money(receiptState(receipt).total)}</td><td>${receiptPayment(receipt)}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function renderReceiptList() {
  const filter = paymentFilter.value;
  const query = westernDigits(receiptSearch.value).trim().toLowerCase();
  const matched = receipts.map(receipt => ({ receipt, state: receiptState(receipt) })).filter(({ receipt, state }) => {
    const profile = profiles.get(receipt.customerId);
    const match = !query || (profile && customerMatches(profile, query)) || [receiptNumber(receipt.id), decimals.format(state.total / 100), date.format(receipt.created), state.credit,
      ...state.entries.map(payment => payment.reference)].some(value => String(value ?? "").toLowerCase().includes(query));
    if (!match) return false;
    if (filter === "all") return true;
    if (filter === "pending") return state.balance > 0 && !state.credit;
    if (filter === "paid") return !state.voided && state.balance <= 0;
    if (filter === "credit") return state.balance > 0 && state.credit;
    if (filter === "verification") return state.pending.length > 0;
    return state.entries.some(payment => payment.method === filter && payment.status !== "rejected") ||
      state.refunds.some(refund => refund.method === filter);
  });
  let label = "صافي المدفوع";
  let total = 0;
  for (const { state } of matched) {
    if (filter === "pending" || filter === "credit") total += state.balance;
    else if (filter === "verification") total += state.pending.reduce((sum, payment) => sum + payment.amount, 0);
    else if (filter === "all" || filter === "paid") total += state.net;
    else total += state.verified.reduce((sum, payment) => sum + (payment.method === filter ? payment.amount : 0), 0) -
      state.refunds.reduce((sum, refund) => sum + (refund.method === filter ? refund.amount : 0), 0);
  }
  if (filter === "pending" || filter === "credit") label = "إجمالي المتبقي";
  if (filter === "verification") label = "قيد التحقق";
  $("#payment-total-label").textContent = label;
  $("#payment-total").innerHTML = money(total);
  $("#more-receipts").parentElement.hidden = matched.length <= receiptLimit;
  $("#receipt-list").innerHTML = receiptsTable(matched.slice(0, receiptLimit).map(entry => entry.receipt), filter === "all" && !query ? "لا توجد فواتير" : "لا توجد فواتير مطابقة");
}

function renderReceipts() {
  if (view === "receipts") return renderReceiptList();
  if (view === "debts") return renderDebts();
  if (view === "statistics" || view === "accounts") return renderOverview();
  if (view !== "sale") return;
  const waiting = [];
  const paid = [];
  for (const receipt of receipts) {
    const state = receiptState(receipt);
    if (paid.length < 4 && !state.voided && state.balance <= 0) paid.push(receipt);
    if (waiting.length < 4 && state.balance > 0 && !state.credit) waiting.push(receipt);
    if (waiting.length >= 4 && paid.length >= 4) break;
  }
  $("#waiting-receipts").innerHTML = receiptsTable(waiting, "لا توجد فواتير بانتظار الدفع");
  $("#paid-receipts").innerHTML = receiptsTable(paid, "لا توجد فواتير مدفوعة");
}

function selectRecentTab(tab) {
  for (const button of recentTabs) {
    const selected = button === tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    document.getElementById(button.getAttribute("aria-controls")).hidden = !selected;
  }
}

function renderOverview() {
  const states = receipts.map(receiptState);
  const posted = states.filter(state => !state.voided);
  const sales = posted.reduce((sum, state) => sum + state.total, 0);
  const paid = states.reduce((sum, state) => sum + state.net, 0);
  const due = posted.reduce((sum, state) => sum + Math.max(0, state.balance), 0);
  const card = (label, value) => `<div class="card"><span>${label}</span><strong>${value}</strong></div>`;
  $("#statistics-summary").innerHTML = [
    card("الفواتير", numbers.format(posted.length)),
    card("المنتجات", numbers.format(products.length)),
    card("فواتير بمتبقي", numbers.format(posted.filter(state => state.balance > 0).length)),
  ].join("");
  $("#accounts-summary").innerHTML = [
    card("إجمالي المبيعات", money(sales)),
    card("صافي المدفوع", money(paid)),
    card("إجمالي المتبقي", money(due)),
  ].join("");
  $("#account-methods").innerHTML = `<dl class="account-methods">${[...paymentMethods].map(([method, provider]) => {
    const total = states.reduce((sum, state) => sum +
      state.verified.reduce((value, payment) => value + (payment.method === method ? payment.amount : 0), 0) -
      state.refunds.reduce((value, refund) => value + (refund.method === method ? refund.amount : 0), 0), 0);
    return `<div class="total"><dt>${provider.name}</dt><dd>${money(total)}</dd></div>`;
  }).join("")}</dl>`;
}

function openReceiptDialog(content) {
  dialog.innerHTML = content;
  if (dialog.open) $("button", dialog).focus();
  else dialog.showModal();
  saleScanner.updatePause();
}

function showParkedCarts() {
  openReceiptDialog(`<header class="card-head"><h2 class="head-copy" id="receipt-title">السلات المعلّقة</h2>
    <button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button></header>
    <div class="payment-options">${register.parked.map(sale => {
      const items = sale.entries.map(([, item]) => item);
      const names = items.slice(0, 2).map(item => displayText(item.name)).join("، ");
      const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      return `<button class="button soft parked-choice" data-resume-sale="${escape(sale.id)}"><span>${names}</span>${money(total)}</button>`;
    }).join("")}</div>`);
}

async function switchCart(resumeId) {
  if (saving || !register || manualItemDialog.open) return;
  try {
    const response = await parkRegister(register.active.id, resumeId);
    applyRegister(response.register);
    if (!response.result) return;
    channels?.postMessage("register");
    if (resumeId && dialog.open) dialog.close();
    notify(resumeId ? "استؤنفت السلة" : "عُلّقت السلة");
  } catch {
    notify("تعذّر تبديل السلة. أعد المحاولة.", true);
  }
}

function showPriceOverride(index) {
  const entry = [...cart.entries()][index];
  if (!entry || saving) return;
  const [key, item] = entry;
  const saleId = register.active.id;
  openReceiptDialog(`<header class="card-head"><h2 class="head-copy" id="receipt-title">سعر ${displayText(item.name)}</h2>
    <button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button></header>
    <form id="cart-price-form" class="ledger-form">${paymentField("price", "السعر في هذه السلة (₪)", (item.price / 100).toFixed(2), true)}
      <label class="field"><span>السبب (اختياري)</span><input name="reason" maxlength="160"></label>
      <p class="form-error" role="alert" hidden></p>
      <button class="button primary" type="submit">حفظ</button>
    </form>`);
  const form = $("#cart-price-form");
  form.onsubmit = async event => {
    event.preventDefault();
    const price = parsePrice(form.elements.price.value);
    if (price === null) {
      $(".form-error", form).textContent = "أدخل سعراً صحيحاً.";
      $(".form-error", form).hidden = false;
      return;
    }
    const reason = form.elements.reason.value.trim();
    const changed = await editCart(items => {
      const current = items.get(key);
      if (!current || register.active.id !== saleId) return false;
      items.set(key, { ...current, price, originalPrice: current.originalPrice ?? current.price, priceReason: reason });
      return true;
    });
    if (changed && dialog.contains(form)) dialog.close();
  };
}

function showReceipt(receipt) {
  const state = receiptState(receipt);
  const profile = profiles.get(receipt.customerId);
  const items = receiptLines(receipt);
  const balance = state.balance < 0 ? "مبلغ للرد" : "المتبقي";
  const editButton = (kind, label, paymentId = "") => `<button class="button soft compact" data-ledger-action="${kind}" data-bill="${receipt.id}" data-entry="${paymentId}">${kind === "correct" ? icon("edit") : ""}${label}</button>`;
  const statuses = { confirmed: "مؤكدة", pending: "بانتظار التحقق", rejected: "ملغاة", reversed: "معكوسة" };
  const labels = { verify: "تأكيد الحوالة", reject: "إلغاء الحوالة المعلّقة", correct: "تصحيح", reverse: "عكس دفعة", return: "إرجاع صنف", refund: "رد مبلغ", change: "تسليم الباقي", void: "إلغاء الفاتورة" };
  const controls = state.voided ? "" : [
    state.total > 0 && !state.pending.length && editButton("return", labels.return),
    state.changeDue > 0 && editButton("change", labels.change),
    state.net === 0 && !state.pending.length && !state.changeDue && editButton("void", labels.void),
  ].filter(Boolean).join("");
  const payments = entries => entries.length ? `<ul class="payment-history">${entries.map(entry => `<li>
    <div class="total"><strong>${methodName(entry.method)}</strong>${money(entry.amount)}</div>
    <div class="count">${statuses[entry.status]}${entry.reference ? ` · <bdi>${displayText(entry.reference)}</bdi>` : ""}</div>
    <div class="receipt-tools">${entry.status === "pending" ? editButton("verify", labels.verify, entry.id) + editButton("reject", labels.reject, entry.id) :
      entry.status === "confirmed" && !entry.holdChange && !state.voided ? editButton("correct", labels.correct, entry.id) +
      (entry.method === "cash" ? "" : editButton("reverse", labels.reverse, entry.id)) : ""}</div>
  </li>`).join("")}</ul>` : "";
  openReceiptDialog(`<header class="card-head"><span class="heading-icon receipt-emblem">${icon("receipt")}</span>
    <div class="head-copy"><h2 id="receipt-title">فاتورة <bdi class="receipt-number">${receiptNumber(receipt.id)}</bdi></h2><p>${date.format(receipt.created)}</p></div>
    <button class="icon-button" data-close title="إغلاق" aria-label="إغلاق">${icon("x")}</button></header>
    <div class="receipt-body">
      ${profile ? `<button class="button quiet compact receipt-profile" data-debt-account="${escape(profile.id)}">${icon("person")}${profileTitle(profile)}</button>` : ""}
      <div class="total receipt-main-total"><strong>${state.balance ? balance : "الإجمالي"}</strong><strong class="total-value">${money(state.balance ? Math.abs(state.balance) : state.total)}</strong></div>
      ${state.balance && state.net ? `<div class="receipt-secondary-totals count"><span>الإجمالي ${money(state.total)}</span><span>المدفوع ${money(state.net)}</span></div>` : ""}
      ${state.changeDue ? `<div class="total"><strong>باقٍ للزبون</strong><strong>${money(state.changeDue)}</strong></div>` : ""}
      <div class="receipt-payment receipt-quick-actions">${receiptPayment(receipt, state, true)}
        ${state.balance < 0 ? editButton("refund", labels.refund) : ""}</div>
      ${payments(state.pending)}
      ${state.refunds.length ? `<div class="total"><strong>تم ردّ</strong>${money(state.refunds.reduce((sum, refund) => sum + refund.amount, 0))}</div>` : ""}
      ${items.some(item => item.quantity) ? `<div class="table-wrap"><table><thead><tr><th>المنتج</th><th>الكمية</th><th>السعر</th><th>المجموع</th></tr></thead>
        <tbody>${items.filter(item => item.quantity).map(item => `<tr><td dir="auto">${displayText(item.name)}${item.grams ? `<br><small>${numbers.format(item.grams)} غ · ${money(item.kilo)} / كغ</small>` : ""}</td><td>${numbers.format(item.quantity)}</td><td>${money(item.price)}</td><td>${money(item.price * item.quantity)}</td></tr>`).join("")}</tbody>
      </table></div>` : ""}
      ${items.some(item => item.returnedQuantity) ? `<div class="returned-items"><strong>الأصناف المُرجعة</strong><ul>${items.filter(item => item.returnedQuantity).map(item =>
        `<li><bdi>${displayText(item.name)}</bdi> × ${numbers.format(item.returnedQuantity)} · ${money(item.price * item.returnedQuantity)}</li>`).join("")}</ul></div>` : ""}
      <details class="receipt-extras">
        <summary>خيارات الفاتورة</summary>
        <div class="receipt-tools">${controls}<button class="button soft compact" data-share-bill="${receipt.id}">مشاركة الفاتورة</button></div>
        ${payments(state.entries.filter(entry => entry.status !== "pending"))}
        ${state.changePayments.length ? `<ul class="payment-history">${state.changePayments.map(entry => `<li>تسليم الباقي · ${methodName(entry.method)} · ${money(entry.amount)}</li>`).join("")}</ul>` : ""}
        ${receipt.ledger?.some(event => event.reason) ? `<ul class="payment-history">${receipt.ledger.filter(event => event.reason).map(event => `<li>
          <strong>${labels[event.kind]}${event.amount ? " · " + money(event.amount) : ""}</strong><div>${displayText(event.reason)}</div></li>`).join("")}</ul>` : ""}
      </details>
    </div>`);
}

async function shareReceipt(receipt) {
  const state = receiptState(receipt);
  const items = receiptLines(receipt);
  const lines = [
    "دكّان · فاتورة " + receiptNumber(receipt.id),
    date.format(receipt.created),
    ...items.filter(item => item.quantity).map(item => westernDigits(item.name) + " × " + numbers.format(item.quantity) + " · ₪" + decimals.format(item.price * item.quantity / 100)),
    ...items.filter(item => item.returnedQuantity).map(item => "مُرجع: " + westernDigits(item.name) + " × " + numbers.format(item.returnedQuantity)),
    "الإجمالي ₪" + decimals.format(state.total / 100),
    "المدفوع ₪" + decimals.format(state.net / 100),
  ];
  if (state.voided) lines.push("فاتورة ملغاة");
  else if (state.balance) lines.push((state.balance > 0 ? "المتبقي ₪" : "مبلغ للرد ₪") + decimals.format(Math.abs(state.balance) / 100));
  if (state.changeDue) lines.push("باقٍ للزبون ₪" + decimals.format(state.changeDue / 100));
  const text = lines.join("\n");
  try {
    if (navigator.share) await navigator.share({ text });
    else {
      await navigator.clipboard.writeText(text);
      notify("تم نسخ الفاتورة");
    }
  } catch (error) {
    if (error.name !== "AbortError") notify("تعذّرت مشاركة الفاتورة.", true);
  }
}

function showPayment(receipt) {
  const state = receiptState(receipt);
  const profile = profiles.get(receipt.customerId);
  if (state.pending.length || state.balance <= 0) {
    showReceipt(receipt);
    return;
  }
  openReceiptDialog(`<header class="card-head">
    <div class="head-copy"><h2 id="receipt-title">طريقة الدفع</h2><p><bdi class="receipt-number">${receiptNumber(receipt.id)}</bdi>${profile ? ` · ${profileTitle(profile)}` : ""}</p></div>
    <strong class="total-value">${money(state.balance)}</strong>
    <button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button></header>
    <div class="payment-options" data-payment-receipt="${receipt.id}">
      <div class="payment-quick-choices">
        <button class="button soft" data-payment-method="cash">${icon("cash")}نقداً</button>
        ${state.credit ? "" : `<button class="button soft" data-payment-method="debt">${icon("debt")}دين</button>`}
      </div>
      ${[...paymentMethods].filter(([method]) => method !== "cash").map(([method, { name, logo }]) => `<button class="button soft payment-choice" data-payment-method="${method}"><span class="payment-logo"><img src="./payments/${logo}" alt=""></span>${name}</button>`).join("")}
      <button class="button quiet" data-close>الدفع لاحقاً</button>
    </div>`);
}

function paymentField(name, label, value = "", required = false) {
  return `<label class="field"><span>${label}</span><input name="${name}" dir="ltr" inputmode="decimal" maxlength="14" value="${value}" ${required ? "required" : ""}></label>`;
}

function showLedgerForm(receipt, kind, choice = "") {
  const state = receiptState(receipt);
  const version = receipt.ledger?.length ?? 0;
  const headings = { payment: methodName(choice), verify: "تحقق من الدفعة", reject: "إلغاء الدفعة المعلّقة",
    correct: "تصحيح طريقة الدفع", reverse: "عكس الدفعة في السجل", return: "إرجاع صنف", refund: "رد مبلغ", change: "تسليم الباقي", void: "إلغاء الفاتورة" };
  const providerField = `<label class="field"><span>طريقة الدفع</span><select name="method">${methodOptions()}</select></label>`;
  const referenceField = '<label class="field"><span>مرجع الدفع (اختياري)</span><input name="reference" maxlength="80"></label>';
  const reasonField = '<label class="field"><span>السبب</span><input name="reason" maxlength="160" required></label>';
  const cash = kind === "payment" && choice === "cash";
  const digital = kind === "payment" && !cash;
  const payment = state.entries.find(entry => entry.id === choice);
  const returnLines = kind === "return" ? receiptLines(receipt).filter(item => item.quantity > 0) : [];
  const lineField = returnLines.length ? `<label class="field"><span>الصنف</span><select name="lineIndex">
    ${returnLines.map(item => `<option value="${item.index}" data-price="${item.price}" data-limit="${item.quantity}">${displayText(item.name)} (${numbers.format(item.quantity)})</option>`).join("")}<option value="">مبلغ يدوي</option>
    </select></label><label class="field return-quantity" hidden><span>الكمية المعادة</span><input name="quantity" inputmode="numeric" dir="ltr" value="1" maxlength="4"></label>` : "";
  const excess = kind === "verify" ? Math.min(payment?.amount ?? 0, Math.max(0, (payment?.amount ?? 0) - state.balance)) : 0;
  const fields = {
    payment: paymentField("amount", "المبلغ (₪)", (state.balance / 100).toFixed(2), true) +
      (cash ? paymentField("tendered", "النقد المستلم (اختياري)") + '<output class="cash-change"></output><label class="weighed-toggle change-held" hidden><input name="holdChange" type="checkbox"> لم نسلّم الباقي للزبون</label>' :
        referenceField + '<label class="weighed-toggle action-note excess-transfer" hidden><input name="acceptExcess" type="checkbox"><span></span></label>'),
    verify: referenceField + (excess ? `<label class="weighed-toggle action-note"><input name="acceptExcess" type="checkbox" required><span>تأكيد الحوالة يعني استلام ${money(excess)} زيادة. تأكد أنها وصلت فعلاً.</span></label>` : ""),
    correct: providerField + reasonField,
    reverse: reasonField,
    return: lineField + paymentField("amount", "قيمة الإرجاع (₪)", "", true) + reasonField +
      `<div class="return-refund" hidden><label class="weighed-toggle"><input name="refundNow" type="checkbox"><span>رددت للزبون <output></output></span></label>
        <label class="field return-refund-method" hidden><span>طريقة ردّ المبلغ</span><select name="refundMethod">${methodOptions()}</select></label></div>`,
    refund: paymentField("amount", "المبلغ المُعاد (₪)", (-state.balance / 100).toFixed(2), true) + providerField + reasonField,
    change: paymentField("amount", "الباقي المُسلّم (₪)", (state.changeDue / 100).toFixed(2), true) + providerField,
    void: reasonField,
  };
  const summary = payment ? payment.amount : state.balance;
  openReceiptDialog(`<header class="card-head"><div class="head-copy"><h2 id="receipt-title">${headings[kind]}</h2></div>
    ${summary > 0 ? money(summary) : ""}<button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button></header>
    <form class="ledger-form" data-bill="${receipt.id}" data-kind="${kind}" data-choice="${escape(choice)}" data-version="${version}" data-balance="${state.balance}">
      ${fields[kind] ?? ""}
      <p class="form-error" role="alert" hidden></p>
      <div class="entry-actions">
        <button class="button primary" type="submit" value="confirmed">${kind === "return" ? "حفظ الإرجاع" : kind === "payment" || kind === "verify" ? "تأكيد الاستلام" : "حفظ"}</button>
        ${digital ? '<button class="button soft" type="submit" value="pending">بانتظار التحقق</button>' : ""}
        <button class="button quiet" type="button" data-receipt="${receipt.id}">رجوع</button>
      </div>
    </form>`);
  if (kind === "return") {
    const form = $("form[data-kind='return']", dialog);
    form.elements.refundMethod.value = state.verified.at(-1)?.method ?? "cash";
    updateReturnForm(form);
  }
}

function updateReturnForm(form, changedField) {
  const { lineIndex, quantity, amount, refundNow } = form.elements;
  const option = lineIndex?.selectedOptions[0];
  if (option) {
    const units = Number(quantity.value);
    $(".return-quantity", form).hidden = !option.value;
    amount.readOnly = Boolean(option.value);
    if (option.value) amount.value = Number.isInteger(units) && units > 0 && units <= Number(option.dataset.limit) ?
      (Number(option.dataset.price) * units / 100).toFixed(2) : "";
    else if (changedField === lineIndex) amount.value = "";
  }
  const value = parsePrice(amount.value) ?? 0;
  const refund = Math.min(value, Math.max(0, value - Number(form.dataset.balance)));
  $(".return-refund", form).hidden = !refund;
  if (!refund) refundNow.checked = false;
  $(".return-refund output", form).innerHTML = money(refund);
  $(".return-refund-method", form).hidden = !refundNow.checked;
  $("button[type=submit]", form).textContent = refundNow.checked ? "حفظ الإرجاع وردّ المبلغ" : "حفظ الإرجاع";
}

async function confirmPayment(form, status) {
  const id = Number(form.dataset.bill);
  const { kind, choice } = form.dataset;
  const values = new FormData(form);
  const amount = values.has("amount") ? parsePrice(String(values.get("amount"))) : undefined;
  const tenderedText = String(values.get("tendered") ?? "").trim();
  const tendered = tenderedText ? parsePrice(tenderedText) : undefined;
  const line = values.get("lineIndex");
  const error = $(".form-error", form);
  error.hidden = true;
  if (amount === null || tendered === null || (tendered !== undefined && tendered < amount)) {
    error.textContent = kind === "return" ? "تحقّق من الكمية وقيمة الإرجاع." : "أدخل المبلغ الصحيح والنقد المستلم.";
    error.hidden = false;
    return;
  }
  const buttons = form.querySelectorAll("button");
  if (form.dataset.saving) return;
  form.dataset.saving = "yes";
  buttons.forEach(option => { option.disabled = true; });
  try {
    const { receipt, recorded, error: failure } = await recordReceiptEvent(id, {
      kind, amount, status, method: kind === "payment" ? choice : values.get("method"),
      paymentId: choice, version: Number(form.dataset.version), reference: values.get("reference"),
      reason: values.get("reason"), label: values.get("label"), tendered, holdChange: values.has("holdChange"),
      lineIndex: line ? Number(line) : undefined, quantity: Number(values.get("quantity")),
      refundMethod: values.has("refundNow") ? values.get("refundMethod") : undefined,
      acceptExcess: values.has("acceptExcess"),
    });
    if (!receipt) throw new Error("Receipt unavailable");
    receipts = receipts.map(saved => saved.id === id ? receipt : saved);
    renderReceipts();
    if (recorded || failure === "changed") {
      if (recorded) channels?.postMessage("receipts");
      if (dialog.contains(form)) showReceipt(receipt);
      notify(recorded ? "تم الحفظ" : "تغيرت الفاتورة. راجع الدفعات.", !recorded);
    } else {
      error.textContent = failure === "pending" ? pendingTransferHelp : failure === "reference" ? "مرجع الدفع مسجّل مسبقاً." : "تحقق من المبلغ وحالة الفاتورة.";
      error.hidden = false;
    }
  } catch (failure) {
    error.textContent = failure?.name === "ConstraintError" ? "مرجع الدفع مسجّل على فاتورة أخرى." : "تعذّر الحفظ. أعد المحاولة.";
    error.hidden = false;
  } finally {
    delete form.dataset.saving;
    buttons.forEach(option => { option.disabled = option.value === "pending" && Boolean(form.elements.acceptExcess?.required); });
  }
}

function profileTitle(profile) {
  return '<bdi dir="' + (!profile.name && profile.phone ? "ltr" : "auto") + '">' + displayText(profileName(profile)) + '</bdi>';
}

function profileAvatar(profile) {
  const letters = profile.name.toLocaleUpperCase().match(/\p{L}/gu)?.slice(0, 2).join("") ?? "";
  return `<span class="debt-avatar" data-tone="${profile.tone}" aria-hidden="true" dir="auto">${letters ? displayText(letters) : icon("person")}</span>`;
}

function debtAccounts() {
  const accounts = new Map([...profiles].map(([id, profile]) => [id, { profile, bills: [], balance: 0 }]));
  for (const receipt of receipts) {
    const account = accounts.get(receipt.customerId);
    if (!account) continue;
    const state = receiptState(receipt);
    account.bills.push({ receipt, state });
    if (state.credit) account.balance += Math.max(0, state.balance);
  }
  return [...accounts.values()].sort((a, b) =>
    b.balance - a.balance || profileName(a.profile).localeCompare(profileName(b.profile), "ar"));
}

function customerMatches(profile, query) {
  const term = searchText(query);
  const digits = customerPhoneKey(term);
  return !term || searchText(profileName(profile)).includes(term) || searchText(profile.phone).includes(term) ||
    Boolean(digits && (customerPhoneKey(profile.phone).includes(digits) || profile.phone.replace(/\D/g, "").includes(term.replace(/\D/g, ""))));
}

function debtRows(accounts, query, choosing = false) {
  const matches = accounts.filter(({ profile }) => customerMatches(profile, query));
  if (!matches.length) return empty(query ? "لا توجد نتائج" : "لا يوجد زبائن");
  const action = choosing ? "data-pick-customer" : "data-debt-account";
  return matches.map(({ profile, balance }) => `
    <button type="button" class="debt-row" ${action}="${escape(profile.id)}">
      ${profileAvatar(profile)}
      <span class="debt-person"><strong>${profileTitle(profile)}</strong>
        ${profile.name && profile.phone ? `<bdi class="count" dir="ltr">${displayText(profile.phone)}</bdi>` : ""}</span>
      <span class="${balance ? "debt-amount" : "count"}">${balance ? money(balance) : "لا دين"}</span>
      ${icon("back")}
    </button>`).join("");
}

function debtRepayments(bills) {
  const groups = new Map();
  for (const { state } of bills) {
    for (const payment of state.verified) {
      if (!payment.repaymentId) continue;
      const group = groups.get(payment.repaymentId) ?? { ...payment, amount: 0 };
      group.amount += payment.amount;
      if (payment.reference) group.reference = payment.reference;
      groups.set(payment.repaymentId, group);
    }
  }
  return [...groups.values()].sort((a, b) => b.at - a.at);
}

function renderDebts() {
  const accounts = debtAccounts();
  const selected = accounts.find(account => account.profile.id === selectedProfile);
  const panel = $("#debt-profile");
  $("#debt-index").hidden = Boolean(selected);
  panel.hidden = !selected;
  if (!selected) {
    $("#debt-total").innerHTML = money(accounts.reduce((total, account) => total + account.balance, 0));
    $("#debt-list").innerHTML = debtRows(accounts, $("#debt-search").value.trim());
    return;
  }
  const { profile, balance, bills } = selected;
  const repayments = debtRepayments(bills);
  panel.innerHTML = `
    <button class="button quiet debt-back" data-debt-back>${icon("back")}كل الزبائن</button>
    <header class="page-heading receipt-page-heading">
      <div class="debt-profile-heading">${profileAvatar(profile)}
        <div class="debt-person"><h1>${profileTitle(profile)}</h1>
          ${profile.name && profile.phone ? `<bdi class="count" dir="ltr">${displayText(profile.phone)}</bdi>` : ""}</div>
      </div>
      <button class="button soft compact" data-edit-debt-profile="${escape(profile.id)}">${icon("edit")}تعديل الزبون</button>
    </header>
    <section class="card debt-balance">
      <div class="total"><strong>الدين المتبقي</strong><strong class="total-value">${money(balance)}</strong></div>
      ${balance ? `<div class="entry-actions">
        <button class="button primary" data-debt-repay="${escape(profile.id)}" data-full="true">تسديد الكل</button>
        <button class="button soft" data-debt-repay="${escape(profile.id)}">دفعة جزئية</button>
      </div>` : ""}
    </section>
    <details class="card records debt-history disclosure" open>
      <summary>سجل الحساب</summary>
      <h2 class="debt-history-title">الفواتير</h2>
      ${bills.length ? `<div class="table-wrap"><table>
        <thead><tr><th>الفاتورة</th><th>التاريخ</th><th>الإجمالي</th><th>الحالة</th></tr></thead>
        <tbody>${bills.map(({ receipt, state }) => `<tr>
          <td><button class="button soft compact" data-receipt="${receipt.id}" aria-label="عرض الفاتورة ${receiptNumber(receipt.id)}"><bdi class="receipt-number">${receiptNumber(receipt.id)}</bdi></button></td>
          <td>${date.format(receipt.created)}</td><td>${money(state.total)}</td><td>${state.voided ? "ملغاة" : state.pending.length ? "حوالة قيد التحقق" : state.balance < 0 ? "مبلغ للرد" : state.balance === 0 ? "مدفوعة" : state.credit ? `دين ${money(state.balance)}` : "بانتظار الدفع"}</td>
        </tr>`).join("")}</tbody></table></div>` : empty("لا توجد فواتير لهذا الزبون")}
      ${repayments.length ? `<h2 class="debt-history-title">الدفعات</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>طريقة الدفع</th><th>التاريخ</th><th>المبلغ</th></tr></thead>
        <tbody>${repayments.map(payment => `<tr><td>${methodName(payment.method)}${payment.reference ? `<br><bdi class="count">${displayText(payment.reference)}</bdi>` : ""}</td>
          <td>${date.format(payment.at)}</td><td>${money(payment.amount)}</td></tr>`).join("")}</tbody></table></div>
      ` : ""}
    </details>`;
}

function showDebtProfile(id) {
  if (!profiles.has(id)) return;
  selectedProfile = id;
  if (dialog.open) dialog.close();
  if (view === "debts") renderDebts();
  else showView("debts");
  window.scrollTo(0, 0);
}

function showCustomerPicker({ sale, receipt }) {
  const account = receipt?.customerId && profiles.get(receipt.customerId);
  const accounts = debtAccounts();
  openReceiptDialog(`<header class="card-head">
    <div class="head-copy"><h2 id="receipt-title">${sale ? "اختر زبون الفاتورة" : "إضافة دين"}</h2>${receipt ? `<p><bdi class="receipt-number">${receiptNumber(receipt.id)}</bdi></p>` : ""}</div>
    <strong class="total-value">${money(sale ? sale.total : balanceDue(receipt))}</strong>
    <button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button>
    </header><div class="ledger-form" id="customer-picker">
      ${account ? `<p class="action-note">تسجيل المبلغ المتبقي على حساب ${profileTitle(account)}</p>
        <button class="button primary" data-pick-customer="${escape(account.id)}">تسجيل الدين</button>` :
        `<div class="debt-picker-tools">
          <label class="search">${icon("search")}<input type="search" aria-label="البحث عن زبون" placeholder="ابحث بالاسم أو الهاتف"></label>
          <button class="button soft compact" data-new-customer>${icon("plus")}زبون جديد</button>
        </div><div class="debt-picker-results">${debtRows(accounts, "", true)}</div>`}
      <p class="form-error" role="alert" hidden></p>
    </div>`);
  const panel = $("#customer-picker");
  const search = $("input", panel);
  if (search) search.oninput = () => {
    if (!panel.dataset.saving) $(".debt-picker-results", panel).innerHTML = debtRows(accounts, search.value.trim(), true);
  };
  panel.onclick = event => {
    const action = event.target.closest("button");
    if (!action || panel.dataset.saving) return;
    if (action.hasAttribute("data-new-customer")) showProfileForm({ sale, receipt });
    else if (action.dataset.pickCustomer) selectCustomer(panel, { sale, receipt }, action.dataset.pickCustomer);
  };
}

function selectCustomer(panel, { sale, receipt }, id) {
  const profile = profiles.get(id);
  if (!profile) return;
  if (!completeCustomer(profile)) showProfileForm({ sale, receipt, profile });
  else if (sale) saveCheckout(panel, sale, { id });
  else saveDebtAssignment(panel, receipt, { id });
}

async function customerTask(panel, task) {
  if (panel.dataset.saving) return;
  panel.dataset.saving = "yes";
  const buttons = panel.querySelectorAll("button");
  const error = $(".form-error", panel);
  error.hidden = true;
  buttons.forEach(button => { button.disabled = true; });
  try {
    await task();
  } catch (failure) {
    error.textContent = failure?.name === "ConstraintError" ? "مرجع الدفع مسجّل مسبقاً." : "تعذّر الحفظ. أعد المحاولة.";
    error.hidden = false;
  } finally {
    delete panel.dataset.saving;
    buttons.forEach(button => { button.disabled = false; });
  }
}

async function customerError(panel, result, choose) {
  const error = $(".form-error", panel);
  const suggestions = $(".customer-matches", panel);
  error.textContent = result.error === "pending" ? pendingTransferHelp : result.error === "identity" ?
    "أدخل اسم الزبون ورقم هاتفه الصحيح." : result.error === "phone" ?
      "رقم الهاتف مسجّل. اختر الحساب الموجود." : "تغيّرت البيانات. أغلق النافذة وحاول مرة أخرى.";
  error.hidden = false;
  if (!suggestions) return;
  suggestions.hidden = true;
  if (result.error !== "phone" || !choose) return;
  await refreshProfiles();
  suggestions.innerHTML = debtRows(debtAccounts().filter(({ profile }) => result.matches.includes(profile.id)), "", true);
  suggestions.hidden = false;
  suggestions.onclick = event => {
    const id = event.target.closest("[data-pick-customer]")?.dataset.pickCustomer;
    if (id) choose(id);
  };
}

async function saveDebtAssignment(panel, receipt, customer) {
  await customerTask(panel, async () => {
    const result = await assignDebt(receipt.id, receipt.ledger?.length ?? 0, customer);
    if (!result.receipt) {
      await customerError(panel, result, receipt.customerId ? showDebtProfile : id => selectCustomer(panel, { receipt }, id));
      await refreshReceipts();
      return;
    }
    channels?.postMessage("profiles");
    channels?.postMessage("receipts");
    await Promise.all([refreshProfiles(), refreshReceipts()]);
    if (dialog.contains(panel)) dialog.close();
    notify("حُفظ الدين");
  });
}

function showProfileForm({ sale, receipt, profile } = {}) {
  const title = profile ? "تعديل الزبون" : "زبون جديد";
  openReceiptDialog(`<header class="card-head"><h2 class="head-copy" id="receipt-title">${title}</h2>
    <button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button></header>
    <form id="debt-profile-form" class="ledger-form">
      <label class="field"><span>اسم الزبون</span><input name="name" maxlength="80" autocomplete="off" dir="auto" value="${escape(profile?.name ?? "")}" required></label>
      <label class="field"><span>رقم الهاتف</span><input type="tel" name="phone" maxlength="40" autocomplete="off" dir="ltr" value="${escape(profile?.phone ?? "")}" required></label>
      <p class="form-error" role="alert" hidden></p>
      <div class="debt-picker-results customer-matches" hidden></div>
      <div class="entry-actions">
        <button class="button primary" type="submit">${sale ? "حفظ ومتابعة للدفع" : receipt ? "إضافة الدين" : "حفظ الزبون"}</button>
        ${sale || receipt ? `<button class="button quiet" type="button" id="customer-picker-return">رجوع</button>` : ""}
      </div>
    </form>`);
  const form = $("#debt-profile-form");
  if (sale || receipt) $("#customer-picker-return").onclick = () => showCustomerPicker({ sale, receipt });
  form.onsubmit = event => {
    event.preventDefault();
    const details = { id: profile?.id, name: form.elements.name.value.trim(), phone: form.elements.phone.value.trim() };
    if (!completeCustomer(details)) {
      customerError(form, { error: "identity" });
      (details.name ? form.elements.phone : form.elements.name).focus();
      return;
    }
    if (sale) {
      saveCheckout(form, sale, details);
      return;
    }
    if (receipt) {
      saveDebtAssignment(form, receipt, details);
      return;
    }
    customerTask(form, async () => {
      const result = await saveCustomer(details);
      if (!result.profile) {
        await customerError(form, result, showDebtProfile);
        return;
      }
      await refreshProfiles();
      channels?.postMessage("profiles");
      if (dialog.contains(form)) showDebtProfile(result.profile.id);
      notify("حُفظ حساب الزبون");
    });
  };
}

function showDebtRepayment(id, full) {
  const account = debtAccounts().find(entry => entry.profile.id === id);
  if (!account?.balance) return;
  const { profile, balance, bills } = account;
  const hasPending = bills.some(entry => entry.state.credit && entry.state.pending.length);
  openReceiptDialog(`<header class="card-head">
    ${profileAvatar(profile)}
    <div class="head-copy"><h2 id="receipt-title">${full ? "تسديد الكل" : "دفعة جزئية"}</h2><p>${profileTitle(profile)}</p></div>
    <strong class="total-value">${money(balance)}</strong><button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button>
    </header><form id="debt-repayment" class="ledger-form">
      ${full ? "" : paymentField("amount", "المبلغ المستلم (₪)", "", true)}
      <details class="debt-method disclosure">
        <summary><span id="debt-method-name">${methodName("cash")}</span><span class="disclosure-action">${icon("edit")}تغيير</span></summary>
        <label class="field"><span>طريقة الدفع</span><select name="method">${methodOptions()}</select></label>
        <label class="field" id="debt-reference" hidden><span>مرجع الدفع (اختياري)</span><input name="reference" maxlength="80" dir="auto"></label>
      </details>
      ${hasPending ? '<p class="count">تحقّق من الحوالات المعلّقة قبل تسجيل الدفعة.</p>' : ""}
      <p class="form-error" role="alert" hidden></p>
      <button class="button primary" type="submit">تأكيد الاستلام</button>
    </form>`);
  const form = $("#debt-repayment");
  if (!full) form.elements.amount.focus();
  form.elements.method.onchange = () => {
    const method = form.elements.method.value;
    $("#debt-method-name").textContent = methodName(method);
    $("#debt-reference").hidden = method === "cash";
  };
  form.onsubmit = event => {
    event.preventDefault();
    const amount = full ? balance : parsePrice(form.elements.amount.value);
    customerTask(form, async () => {
      const result = await repayDebt(id, { amount, balance, method: form.elements.method.value, reference: form.elements.reference.value });
      if (!result.receipts) {
        const error = $(".form-error", form);
        error.textContent = result.error === "pending" ? pendingTransferHelp : result.error === "changed" ?
          "تغيّر الرصيد. أعد فتح الدفعة." : "أدخل مبلغاً أكبر من صفر ولا يتجاوز الرصيد.";
        error.hidden = false;
        await refreshReceipts();
        return;
      }
      channels?.postMessage("receipts");
      await refreshReceipts();
      if (dialog.contains(form)) dialog.close();
      notify(amount === balance ? "سُدّد الدين بالكامل" : "تم تسجيل الدفعة");
    });
  };
}

function showBackup(importing = false) {
  openReceiptDialog(`<header class="card-head"><h2 class="head-copy" id="receipt-title">${importing ? "استعادة نسخة احتياطية" : "نسخ احتياطي"}</h2>
    <button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button></header>
    <form id="backup-form" class="ledger-form">
      <p class="action-note">${importing ? "اختر ملف دكّان من التنزيلات أو تطبيق الملفات، واكتب نفس كلمة المرور التي استخدمتها عند حفظ النسخة." :
        "احفظ نسخة من سجلات دكّان. ابحث عن الملف في التنزيلات أو تطبيق الملفات، واحتفظ بكلمة المرور لأنك ستحتاجها عند الاستعادة."}</p>
      ${importing ? '<label class="field"><span>ملف النسخة</span><input type="file" name="file" accept=".json,application/json" required></label>' : ""}
      <label class="field"><span>${importing ? "كلمة مرور النسخة" : "كلمة مرور للنسخة (8 أحرف أو أكثر)"}</span><input type="password" name="passphrase" minlength="8" required></label>
      <p class="form-error" role="alert" hidden></p>
      <p class="action-note backup-status" role="status" hidden></p>
      <div class="entry-actions">
        <button class="button primary" type="submit">${importing ? "استعادة النسخة" : "تنزيل النسخة"}</button>
        <button class="button soft backup-switch" type="button">${importing ? "رجوع" : "استعادة نسخة موجودة"}</button>
      </div>
    </form>`);
  const form = $("#backup-form");
  $(".backup-switch", form).onclick = () => showBackup(!importing);
  form.onsubmit = async event => {
    event.preventDefault();
    const error = $(".form-error", form);
    const status = $(".backup-status", form);
    error.hidden = true;
    status.hidden = true;
    const buttons = form.querySelectorAll("button");
    buttons.forEach(button => { button.disabled = true; });
    try {
      const secret = form.elements.passphrase.value;
      if (importing) {
        await restoreShop(await decryptBackup(await form.elements.file.files[0].text(), secret));
        await Promise.all([refreshProducts(), refreshReceipts(), refreshRegister(), refreshProfiles()]);
        for (const type of ["products", "receipts", "register", "profiles"]) channels?.postMessage(type);
        status.textContent = "تمت استعادة النسخة.";
      } else {
        const content = await encryptBackup(await exportShop(), secret);
        const filename = "dukkan-" + businessDay(Date.now()) + ".json";
        downloadFile(content, filename, "application/json");
        status.innerHTML = `ابحث عن <bdi>${filename}</bdi> في التنزيلات أو تطبيق الملفات.`;
      }
      form.reset();
      status.hidden = false;
    } catch (failure) {
      error.textContent = failure?.message === "basket-conflict" ?
        "تختلف سلة على هذا الجهاز عن فاتورة في النسخة. لم يتغيّر شيء. راجع السلات الحالية والمعلّقة أولاً." :
        importing ? "تعذّرت الاستعادة. تحقق من كلمة المرور والملف أو من تعارض السجلات." : "تعذّر تنزيل النسخة.";
      error.hidden = false;
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  };
}

const defaultShift = key => ({ key, opening: 0, counted: null, movements: [] });

function shiftTotals(day, shift) {
  const accounts = new Map([...paymentMethods.keys()].map(method => [method, { received: 0, returned: 0, in: 0, out: 0, fee: 0 }]));
  let sales = 0;
  let reductions = 0;
  let due = 0;
  let pending = 0;
  let changeDue = 0;
  for (const receipt of receipts) {
    const state = receiptState(receipt);
    if (businessDay(receipt.created) === day) sales += receipt.total;
    due += Math.max(0, state.balance);
    pending += state.pending.reduce((sum, entry) => sum + entry.amount, 0);
    changeDue += state.changeDue;
    for (const payment of state.entries) {
      if (payment.status === "confirmed" || payment.status === "reversed") {
        const account = accounts.get(payment.method);
        if (account && businessDay(payment.at) === day) account.received += payment.holdChange ? payment.tendered : payment.amount;
        if (account && payment.reversedAt && businessDay(payment.reversedAt) === day) account.returned += payment.amount;
      }
    }
    for (const refund of state.refunds) {
      if (businessDay(refund.at) === day) accounts.get(refund.method).returned += refund.amount;
    }
    for (const change of state.changePayments) {
      if (businessDay(change.at) === day) accounts.get(change.method).returned += change.amount;
    }
    let value = receipt.total;
    for (const event of receipt.ledger ?? []) {
      if (event.kind !== "return" && event.kind !== "void") continue;
      const amount = event.kind === "return" ? event.amount : value;
      if (businessDay(event.at) === day) reductions += amount;
      value -= amount;
    }
  }
  for (const move of shift.movements) accounts.get(move.method)[move.kind] += move.amount;
  const cash = accounts.get("cash");
  const expected = shift.opening + cash.received - cash.returned + cash.in - cash.out - cash.fee;
  return { sales, reductions, due, pending, changeDue, accounts, expected };
}

async function showShift(day = businessDay(Date.now())) {
  const key = "shift:" + day;
  try {
    const shift = await getShopRecord(key) ?? defaultShift(key);
    const report = shiftTotals(day, shift);
    const totals = [
      ["المبيعات", report.sales], ["المرتجعات والإلغاءات", report.reductions],
      ["متبقي كل الفواتير", report.due], ["قيد التحقق", report.pending], ["باقي الزبائن", report.changeDue], ["النقد المتوقع", report.expected],
    ];
    if (shift.counted !== null) totals.push(["فرق الصندوق", shift.counted - report.expected]);
    openReceiptDialog(`<header class="card-head"><h2 class="head-copy" id="receipt-title">الوردية</h2>
      <button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button></header>
      <div class="ledger-form">
        <label class="field"><span>اليوم</span><input id="shift-date" type="date" dir="ltr" value="${day}"></label>
        ${totals.map(([label, amount]) => `<div class="total"><span>${label}</span>${money(amount)}</div>`).join("")}
        <div class="table-wrap"><table><thead><tr><th>الحساب</th><th>مستلم</th><th>مُعاد</th><th>عمولة</th><th>الصافي</th></tr></thead>
        <tbody>${[...report.accounts].map(([method, account]) => `<tr><td>${methodName(method)}</td><td>${money(account.received)}</td><td>${money(account.returned)}</td><td>${money(account.fee)}</td><td>${money(account.received - account.returned + account.in - account.out - account.fee)}</td></tr>`).join("")}</tbody></table></div>
        <form id="shift-balances" class="shift-form">
          ${paymentField("opening", "رصيد افتتاح الصندوق (₪)", (shift.opening / 100).toFixed(2), true)}
          ${paymentField("counted", "النقد المعدود (₪)", shift.counted === null ? "" : (shift.counted / 100).toFixed(2))}
          <button class="button soft" type="submit">حفظ الرصيد</button>
        </form>
        <form id="shift-movement" class="shift-form">
          <label class="field"><span>حركة الصندوق أو الحساب</span><select name="kind"><option value="out">صرف</option><option value="in">إيداع</option><option value="fee">عمولة</option></select></label>
          <label class="field"><span>الحساب</span><select name="method">${methodOptions()}</select></label>
          ${paymentField("amount", "المبلغ (₪)", "", true)}
          <label class="field"><span>السبب</span><input name="reason" maxlength="160" required></label>
          <button class="button soft" type="submit">تسجيل الحركة</button>
        </form>
        ${shift.movements.length ? `<ul class="payment-history">${shift.movements.map(move => `<li>${methodName(move.method)} · ${displayText(move.reason)} · ${money(move.amount)}</li>`).join("")}</ul>` : ""}
        <button class="button quiet" id="shift-export" type="button">تنزيل التقرير</button>
      </div>`);
    $("#shift-date").onchange = event => { if (event.target.value) showShift(event.target.value); };
    const saveShift = (selector, change) => {
      const form = $(selector);
      form.onsubmit = async event => {
        event.preventDefault();
        const next = change(new FormData(form));
        if (!next) {
          notify("تحقق من المبلغ المدخل.", true);
          return;
        }
        const button = $('[type="submit"]', form);
        if (button.disabled) return;
        button.disabled = true;
        try {
          await changeShopRecord(key, current => next(current ?? defaultShift(key)));
          if (dialog.contains(form)) await showShift(day);
        } catch {
          notify("تعذّر حفظ الوردية.", true);
        } finally {
          button.disabled = false;
        }
      };
    };
    saveShift("#shift-balances", values => {
      const opening = parsePrice(String(values.get("opening")));
      const countedText = String(values.get("counted")).trim();
      const counted = countedText ? parsePrice(countedText) : null;
      if (opening === null || (countedText && counted === null)) return;
      return current => ({ ...current, opening, counted });
    });
    saveShift("#shift-movement", values => {
      const amount = parsePrice(String(values.get("amount")));
      const reason = String(values.get("reason")).trim();
      const kind = values.get("kind");
      const method = values.get("method");
      if (!amount || !reason || !["in", "out", "fee"].includes(kind) || !paymentMethods.has(method)) return;
      return current => ({ ...current, movements: [...current.movements, { kind, method, amount, reason }] });
    });
    $("#shift-export").onclick = () => {
      const rows = [day, ...totals.map(([label, amount]) => label + "," + (amount / 100).toFixed(2)), "الحساب,مستلم,معاد,إيداع,صرف,عمولة"];
      for (const [method, account] of report.accounts) {
        rows.push([methodName(method), ...Object.values(account).map(amount => (amount / 100).toFixed(2))].join(","));
      }
      downloadFile("\uFEFF" + rows.join("\n"), "dukkan-shift-" + day + ".csv", "text/csv;charset=utf-8");
    };
  } catch {
    notify("تعذّر فتح تقرير الوردية.", true);
  }
}

function checkout() {
  if (!register || !cart.size || saving || manualItemDialog.open) return;
  const total = [...cart.values()].reduce((sum, item) => sum + item.price * item.quantity, 0);
  showCustomerPicker({ sale: { id: register.active.id, version: register.version, total } });
}

async function saveCheckout(panel, sale, customer) {
  if (saving) return;
  saving = true;
  saleScanner.updatePause();
  renderCart();
  try {
    await customerTask(panel, async () => {
      const { register: next, result } = await finishRegister(sale.id, sale.version, customer);
      applyRegister(next);
      if (!result.receipt) {
        await customerError(panel, result, id => selectCustomer(panel, { sale }, id));
        return;
      }
      const { receipt, profile, changed } = result;
      if (changed || !profiles.has(profile.id)) await refreshProfiles();
      if (changed) channels?.postMessage("profiles");
      saleScanner.clearEntry();
      receipts = [receipt, ...receipts.filter(saved => saved.id !== receipt.id)];
      renderReceipts();
      selectRecentTab(recentTabs[0]);
      channels?.postMessage("register");
      channels?.postMessage("receipts");
      if (dialog.contains(panel)) showPayment(receipt);
    });
  } finally {
    saving = false;
    saleScanner.updatePause();
    renderCart();
  }
}

class ScannerPanel {
  constructor(mode) {
    this.mode = mode;
    const container = $("#" + mode + "-scanner");
    const template = $("#scanner-template").content.cloneNode(true);
    hydrate(template);
    container.append(template);
    this.root = $(".scanner", container);
    this.entry = $(".entry", this.root);
    this.form = $(".product-form", this.root);
    this.unknown = $(".unknown-entry", this.root);
    this.message = $(".scanner-message", this.root);
    this.retry = $(".camera-retry", this.root);
    this.torch = $(".torch", this.root);
    this.cameraSwitch = $(".camera-switch", this.root);
    this.focusButton = $(".focus-lock", this.root);
    this.focusControl = $(".focus-distance", this.root);
    this.focusSlider = $("input", this.focusControl);
    this.focusValue = $(".focus-value", this.focusControl);
    this.focusLabel = $(".focus-label", this.focusControl);
    this.focusStatus = $(".focus-status", this.root);
    this.readButton = $(".read-barcode", this.root);
    this.focus = null;
    this.camera = new CameraScanner($("video", this.root), $(".aim", this.root), {
      state: (state, torch) => this.setCamera(state, torch),
      cameras: (cameras, active) => {
        this.cameras = cameras;
        this.cameraIndex = cameras.findIndex(camera => camera.deviceId === active);
        this.cameraSwitch.hidden = cameras.length < 2;
      },
      focus: focus => this.setFocusControls(focus),
      knownCode: async barcode => Boolean(await getProduct(productKey(barcode))),
      error: message => {
        this.retry.hidden = this.status !== "off";
        this.say(message, true);
      },
      code: (barcode, alternate) => this.readCameraCode(barcode, alternate),
    });
    this.status = "off";
    this.booking = false;
    this.addAfterSaving = false;
    this.version = 0;
    const register = mode === "products";
    $(".sale-search", this.root).hidden = register;
    $(".dismiss-scanner", this.root).hidden = !register;
    if (register) {
      $(".scanner-title", this.root).textContent = "مسح منتج";
      $(".scanner-title", this.root).id = "product-editor-title";
    }
    $(".dismiss-scanner", this.root).onclick = () => hideRegistration();
    this.retry.onclick = () => this.start(true);
    this.readButton.onclick = () => this.requestCameraRead();
    this.cameraSwitch.onclick = () => {
      const next = this.cameras[(this.cameraIndex + 1) % this.cameras.length];
      this.camera.switchCamera(next.deviceId);
    };
    this.focusButton.onclick = () => {
      if (this.focus) this.applyFocus(!this.focus.locked);
    };
    this.focusSlider.oninput = () => {
      const value = this.focusSlider.valueAsNumber;
      this.showFocusDistance(value);
      this.queueFocus(value);
    };
    this.focusSlider.onchange = () => this.queueFocus(this.focusSlider.valueAsNumber, 0);
    this.torch.onclick = async () => {
      const session = this.camera.session;
      const active = await this.camera.toggleTorch();
      if (session !== this.camera.session) return;
      this.torch.setAttribute("aria-pressed", String(active));
      this.torch.setAttribute("aria-label", active ? "إيقاف الفلاش" : "تشغيل الفلاش");
    };
    this.root.querySelectorAll(".cancel-entry").forEach(button => {
      button.onclick = () => {
        if (this.mode === "products" && !productCameraRequested) {
          hideRegistration();
          return;
        }
        this.clearEntry();
        $(this.mode === "sale" ? ".sale-filter" : ".dismiss-scanner", this.root).focus();
      };
    });
    $(".add-unknown", this.root).onclick = () => showProductForSale(this.barcode);
    this.form.onsubmit = event => {
      event.preventDefault();
      this.submitProduct();
    };
  }

  setCamera(state, torch) {
    this.status = state;
    this.root.classList.toggle("live", state === "live");
    this.root.classList.toggle("starting", state === "starting");
    if (state === "off") {
      this.cameraSwitch.hidden = true;
      clearTimeout(this.focusTimer);
      this.focusTimer = undefined;
      this.focusWanted = undefined;
      this.applyingFocus = false;
      this.focusButton.disabled = false;
      this.setFocusControls(null);
    }
    this.torch.hidden = !torch;
    if (!torch) {
      this.torch.setAttribute("aria-pressed", "false");
      this.torch.setAttribute("aria-label", "تشغيل الفلاش");
    }
    this.updatePause();
  }

  setFocusControls(focus) {
    this.focus = focus;
    const locked = Boolean(focus?.locked);
    const manual = focus?.mode === "manual";
    const live = this.status === "live";
    this.focusButton.hidden = !live || !focus || (manual && !focus.auto);
    this.focusButton.textContent = locked ? "تركيز تلقائي" : manual ? "تثبيت التركيز" : "تركيز لمرة واحدة";
    this.focusButton.setAttribute("aria-pressed", String(locked));
    this.focusStatus.hidden = !live;
    this.focusStatus.textContent = manual ? locked ? "التركيز مثبّت" : "حرّك الشريط لتثبيت المسافة" :
      focus ? "هذه الكاميرا تدعم التركيز لمرة واحدة." : "تعديل مسافة التركيز غير متاح لهذه الكاميرا.";
    this.focusControl.hidden = !live || !manual;
    if (!this.focusControl.hidden) {
      const raw = focus.unit === "position";
      this.focusLabel.textContent = raw ? "موضع العدسة" : "مسافة التركيز";
      this.focusSlider.min = focus.min;
      this.focusSlider.max = focus.max;
      this.focusSlider.step = focus.step;
      if (this.focusWanted === undefined && !this.applyingFocus) {
        this.focusSlider.value = focus.distance ?? focus.position;
        this.showFocusDistance(this.focusSlider.valueAsNumber);
      }
    }
    this.updatePause();
  }

  showFocusDistance(value) {
    const { unit, min, max } = this.focus;
    const distance = unit === "position"
      ? Math.round((value - min) / (max - min || 1) * 100) + "%"
      : Math.round(value * 100) + " سم";
    this.focusValue.textContent = distance;
    this.focusSlider.setAttribute("aria-valuetext", distance);
  }

  queueFocus(value, delay = 70) {
    if (!Number.isFinite(value)) return;
    this.focusWanted = value;
    this.focusButton.disabled = true;
    this.updatePause();
    if (this.applyingFocus) return;
    if (this.focusTimer !== undefined) {
      if (delay) return;
      clearTimeout(this.focusTimer);
    }
    this.focusTimer = setTimeout(() => {
      this.focusTimer = undefined;
      const distance = this.focusWanted;
      this.focusWanted = undefined;
      this.applyFocus(true, distance);
    }, delay);
  }

  async applyFocus(locked, distance) {
    const session = this.camera.session;
    this.applyingFocus = this.focusButton.disabled = true;
    this.updatePause();
    this.say("");
    try {
      if (!locked || distance !== this.focus?.distance) await this.camera.setFocusLocked(locked, distance);
    } finally {
      if (session === this.camera.session) {
        this.applyingFocus = this.focusButton.disabled = false;
        if (this.focusWanted !== undefined) this.queueFocus(this.focusWanted, 0);
        else this.setFocusControls(this.focus);
      }
    }
  }

  start(retry = false) {
    if (this.status !== "off" || (!retry && !this.retry.hidden)) return;
    this.retry.hidden = true;
    this.say("");
    this.camera.start();
  }

  say(message, error = false) {
    this.message.hidden = !message;
    this.message.textContent = westernDigits(message);
    this.message.classList.toggle("error", error);
  }

  updatePause() {
    const paused = this.applyingFocus || this.focusWanted !== undefined || !this.entry.hidden || (this.mode === "sale" && (dialog.open || productDialog.open || manualItemDialog.open || saving));
    if (paused || this.status !== "live") this.clearCameraRead();
    const reading = Boolean(this.cameraReadTimer);
    this.camera.paused = !reading;
    this.root.classList.toggle("paused", !reading);
    this.readButton.hidden = this.status !== "live";
    this.readButton.disabled = paused || reading || Boolean(this.acceptingCameraCode);
    this.readButton.textContent = reading ? "جارٍ قراءة الباركود…" : "قراءة الباركود";
    let caption = reading ? "ضع الباركود داخل الإطار" : "اضغط قراءة الباركود";
    if (this.status === "starting") caption = "جارٍ تشغيل الكاميرا";
    else if (reading && this.focus?.locked) caption = "حرّك الباركود حتى يتّضح";
    $(".camera-caption", this.root).textContent = caption;
  }

  clearCameraRead() {
    clearTimeout(this.cameraReadTimer);
    this.cameraReadTimer = undefined;
  }

  requestCameraRead() {
    if (this.readButton.disabled || this.status !== "live") return;
    primeSound();
    this.say("");
    this.camera.resetCode();
    this.cameraReadTimer = setTimeout(() => {
      this.clearCameraRead();
      this.updatePause();
      this.say(this.mode === "sale" ? "لم نقرأ الباركود. قرّبه من الإطار أو ابحث عن المنتج باسمه." :
        "لم نقرأ الباركود. قرّبه من الإطار وحاول مرة أخرى.", true);
    }, 5000);
    this.updatePause();
  }

  async readCameraCode(barcode, alternate) {
    if (!this.cameraReadTimer) return;
    this.acceptingCameraCode = true;
    this.clearCameraRead();
    this.updatePause();
    try {
      await this.acceptCode(barcode, alternate);
    } finally {
      this.acceptingCameraCode = false;
      this.updatePause();
    }
  }

  showEntry(section) {
    for (const panel of [this.form, this.unknown]) panel.hidden = panel !== section;
    this.entry.hidden = false;
    this.root.classList.toggle("entry-active", section === this.form);
    this.updatePause();
  }

  clearEntry() {
    this.version += 1;
    this.barcode = "";
    this.entry.hidden = true;
    this.root.classList.remove("uncoded", "entry-active");
    if (this.mode === "products") $(".scanner-title", this.root).textContent = "مسح منتج";
    this.form.reset();
    this.updatePause();
  }

  close() {
    this.camera.stop({ forgetBarcode: true });
    this.clearEntry();
    this.say("");
  }

  async acceptCode(barcode, alternate) {
    if (this.booking || (this.mode === "sale" && (saving || dialog.open))) return;
    const version = ++this.version;
    const cameraSession = this.camera.session;
    const key = productKey(barcode);
    let product;
    try {
      product = await getProduct(key);
      if (!product && alternate) product = await getProduct(productKey(alternate));
    } catch {
      this.say("تعذّر الوصول إلى المنتجات المحفوظة.", true);
      return;
    }
    if (version !== this.version || cameraSession !== this.camera.session) return;
    if (this.mode === "sale" && (saving || dialog.open || productDialog.open || manualItemDialog.open)) return;
    this.say("");
    scanFeedback();
    if (this.mode === "products") {
      if (product) {
        this.clearEntry();
        this.say("مسجّل مسبقاً · " + product.name);
      } else {
        this.openForm(barcode);
      }
    } else if (product) {
      this.clearEntry();
      await addToCart(product);
    } else {
      this.barcode = barcode;
      $(".barcode-badge", this.unknown).textContent = westernDigits(barcode);
      this.showEntry(this.unknown);
      $(".add-unknown", this.root).focus();
    }
  }

  openForm(barcode, product = null) {
    this.version += 1;
    this.say("");
    this.barcode = barcode;
    this.edit = product;
    this.root.classList.toggle("uncoded", !barcode);
    if (this.mode === "products") $(".scanner-title", this.root).textContent = product ? "تعديل المنتج" : barcode ? "تسجيل منتج" : "منتج بدون باركود";
    this.form.reset();
    this.form.elements.name.value = westernDigits(product?.name ?? "");
    this.form.elements.price.value = product ? (product.price / 100).toFixed(2) : "";
    this.form.elements.aliases.value = product?.aliases?.join("\n") ?? "";
    $(".product-aliases", this.form).hidden = !product || !barcode;
    $(".entry-title", this.form).textContent = product ? "تعديل المنتج" : "تسجيل منتج";
    $(".barcode-badge", this.form).textContent = westernDigits(barcode);
    $(".barcode-badge", this.form).hidden = !barcode;
    $(".form-error", this.form).hidden = true;
    $(".save-product span:last-child", this.form).textContent = this.addAfterSaving ? "حفظ وإضافة للسلة" : product ? "حفظ التعديل" : barcode ? "حفظ ومسح التالي" : "حفظ المنتج";
    this.showEntry(this.form);
    this.form.elements.name.focus();
  }

  async submitProduct() {
    if (this.booking) return;
    const name = westernDigits(this.form.elements.name.value.trim());
    const price = parsePrice(this.form.elements.price.value);
    const error = $(".form-error", this.form);
    error.hidden = true;
    if (!name || price === null) {
      error.textContent = !name ? "أدخل اسم المنتج." : "أدخل سعراً صحيحاً مثل 5 أو 5.50.";
      error.hidden = false;
      (!name ? this.form.elements.name : this.form.elements.price).focus();
      return;
    }
    const version = this.version;
    const uncoded = !this.barcode;
    const key = this.edit?.key ?? (uncoded ? newUncodedProductKey() : productKey(this.barcode));
    const aliases = [...new Set(this.form.elements.aliases.value.split(/\r?\n/).map(value => westernDigits(value.trim())).filter(Boolean))]
      .filter(value => productKey(value) !== key);
    if (aliases.some(value => value.length > 120)) {
      error.textContent = "أدخل رمزاً واحداً في كل سطر.";
      error.hidden = false;
      return;
    }
    const product = { key, barcode: this.barcode, name, price, aliases, aliasKeys: [...new Set(aliases.map(productKey))] };
    const submit = $(".save-product", this.form);
    const cancel = $(".cancel-entry", this.form);
    this.booking = submit.disabled = cancel.disabled = true;
    try {
      const forSale = this.addAfterSaving;
      const next = await saveProduct(product, Boolean(this.edit), forSale ? this.saleId : undefined);
      if (next) {
        applyRegister(next);
        channels?.postMessage("register");
      }
      if (version === this.version) {
        if (forSale) {
          hideRegistration();
          notify("تم حفظ المنتج وإضافته للسلة · " + name);
        } else {
          if (productCameraRequested) this.clearEntry();
          else hideRegistration();
          notify("تم حفظ المنتج · " + name);
        }
      } else {
        notify("تم حفظ المنتج · " + name);
      }
      refreshProducts();
      channels?.postMessage("products");
      navigator.storage?.persist?.().catch(() => {});
    } catch (failure) {
      error.textContent = failure.name === "ConstraintError" ? "هذا الباركود مسجّل مسبقاً. افتح المنتج من الدليل لتعديله." :
        failure.name === "SaleChangedError" ? "تغيّرت السلة. أغلق النافذة وافتح المنتج من جديد." : "تعذّر حفظ المنتج. حاول مرة أخرى.";
      error.hidden = false;
      refreshProducts();
    } finally {
      this.booking = submit.disabled = cancel.disabled = false;
    }
  }
}

function showRegistration(startCamera = false) {
  productCameraRequested = startCamera;
  if (view !== "products") showView("products");
  productScanner.addAfterSaving = false;
  if (!productDialog.open) productDialog.showModal();
  if (startCamera) {
    productScanner.clearEntry();
    startVisibleCamera();
  } else productScanner.camera.stop();
}

function showProductForSale(barcode, details) {
  if (!register) return;
  productCameraRequested = false;
  productScanner.close();
  productScanner.addAfterSaving = true;
  productScanner.saleId = register.active.id;
  if (!productDialog.open) productDialog.showModal();
  saleScanner.clearEntry();
  productScanner.openForm(barcode);
  if (details) {
    productScanner.form.elements.name.value = details.name;
    productScanner.form.elements.price.value = details.price;
  }
}

function hideRegistration() {
  if (productDialog.open) productDialog.close();
}

function startVisibleCamera() {
  if (document.hidden) return;
  if (view === "sale") saleScanner.start();
  if (view === "products" && productCameraRequested && productDialog.open) productScanner.start();
}

hydrate(document);
const saleScanner = new ScannerPanel("sale");
const productScanner = new ScannerPanel("products");
document.addEventListener("pointerdown", primeSound, { once: true });
document.addEventListener("keydown", primeSound, { once: true });
if ("requestIdleCallback" in window) requestIdleCallback(warmBarcodeReader, { timeout: 1600 });
else setTimeout(warmBarcodeReader, 500);
for (const [id, { name }] of paymentMethods) paymentFilter.add(new Option(name, id));
paymentFilter.onchange = receiptSearch.oninput = () => {
  receiptLimit = pageSize;
  renderReceiptList();
};
$("#more-receipts").onclick = () => {
  receiptLimit += pageSize;
  renderReceiptList();
};
dialog.addEventListener("submit", event => {
  if (!event.target.matches("form[data-kind][data-bill]")) return;
  event.preventDefault();
  confirmPayment(event.target, event.submitter?.value);
});
dialog.addEventListener("input", event => {
  const form = event.target.closest("form[data-kind][data-bill]");
  if (form?.dataset.kind === "return") updateReturnForm(form, event.target);
  if (form?.dataset.kind === "payment" && form.elements.acceptExcess) {
    const amount = parsePrice(form.elements.amount.value);
    const excess = (amount ?? 0) - Number(form.dataset.balance);
    const warning = $(".excess-transfer", form);
    const consent = form.elements.acceptExcess;
    warning.hidden = excess <= 0;
    consent.required = excess > 0;
    if (event.target === form.elements.amount) consent.checked = false;
    $("span", warning).innerHTML = excess > 0 ? `تأكدت من استلام ${money(excess)} زيادة عن المتبقي.` : "";
    $("button[value=pending]", form).disabled = excess > 0;
  }
  if (!form?.elements.tendered) return;
  const amount = parsePrice(form.elements.amount.value);
  const tendered = parsePrice(form.elements.tendered.value);
  $(".cash-change", form).textContent = tendered !== null && amount !== null && tendered >= amount ?
    "الباقي " + decimals.format((tendered - amount) / 100) + " ₪" : "";
  $(".change-held", form).hidden = tendered === null || amount === null || tendered <= amount;
  if ($(".change-held", form).hidden) form.elements.holdChange.checked = false;
});
document.addEventListener("input", event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !["text", "search", "tel"].includes(input.type) || event.isComposing) return;
  const converted = westernDigits(input.value);
  const value = input.inputMode === "decimal" ? converted.replace(/[٫,]/g, ".") : converted;
  if (value === input.value) return;
  const { selectionStart, selectionEnd, selectionDirection } = input;
  input.value = value;
  input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
}, { capture: true });
$("#product-filter").oninput = () => {
  productLimit = pageSize;
  renderProducts();
};
$("#more-products").onclick = () => {
  productLimit += pageSize;
  renderProducts();
};
const saleSearch = $("#sale-scanner .sale-filter");
const saleResults = $("#sale-scanner .sale-results");
saleSearch.addEventListener("input", renderSaleSearch);
saleSearch.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    $("[data-add]", saleResults)?.click();
  }
});
saleResults.addEventListener("mousedown", event => {
  if (event.button === 0 && event.target.closest("button[data-add]")) event.preventDefault();
});
saleResults.addEventListener("click", async event => {
  const button = event.target.closest("button[data-add]");
  if (!button || button.disabled) return;
  const product = products.find(item => item.key === button.dataset.add);
  if (!product) return;
  const query = saleSearch.value;
  button.disabled = true;
  try {
    if (await addToCart(product) && saleSearch.value === query) {
      saleSearch.value = "";
      renderSaleSearch();
    }
  } finally {
    button.disabled = false;
  }
});
$("#register-product").onclick = () => showRegistration(true);
$("#register-uncoded").onclick = () => {
  showRegistration();
  productScanner.close();
  productScanner.openForm("");
};
$("#checkout").onclick = checkout;
$("#shop-backup").onclick = () => showBackup();
$("#shift-report").onclick = () => showShift();
$("#accounts-shift").onclick = () => showShift();
$("#nav-more").onclick = () => {
  openReceiptDialog(`<header class="card-head"><h2 id="receipt-title" class="head-copy">المزيد</h2><button class="icon-button" data-close aria-label="إغلاق">${icon("x")}</button></header>
    <div class="payment-options">
      <button class="button soft payment-choice" data-view="statistics">${icon("statistics")}الإحصائيات</button>
      <button class="button soft payment-choice" data-view="accounts">${icon("cash")}الحسابات</button>
    </div>`);
};
$("#new-debt-customer").onclick = () => showProfileForm();
$("#debt-search").oninput = renderDebts;
for (const [index, tab] of recentTabs.entries()) {
  tab.onclick = () => selectRecentTab(tab);
  tab.onkeydown = event => {
    let target;
    if (event.key === "Home") target = recentTabs[0];
    if (event.key === "End") target = recentTabs.at(-1);
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") target = recentTabs[1 - index];
    if (!target) return;
    event.preventDefault();
    selectRecentTab(target);
    target.focus();
  };
}
$("#park-cart").onclick = () => switchCart();
$("#parked-carts").onclick = showParkedCarts;
manualItemToggle.onclick = () => setManualItemOpen(true);
$("#manual-item-cancel").onclick = () => setManualItemOpen(false);
$("#manual-item-close").onclick = () => setManualItemOpen(false);
$("#save-manual-product").onclick = () => {
  const { name, price } = manualItemForm.elements;
  const details = { name: name.value, price: price.value };
  setManualItemOpen(false);
  showProductForSale("", details);
};
manualItemForm.oninput = updateWeightFields;
manualItemForm.onsubmit = async event => {
  event.preventDefault();
  if (saving || !manualItemDialog.open) return;
  const weighed = manualItemForm.elements.weighed.checked;
  const item = weighed ? measuredItem() : { price: parsePrice(manualItemForm.elements.price.value) };
  if (!item || item.price === null) {
    manualItemError.textContent = weighed ? "تحقق من الوزن وسعر الكيلو." : "أدخل سعراً صحيحاً مثل 5 أو 5.50.";
    manualItemError.hidden = false;
    (weighed ? manualItemForm.elements.grams : manualItemForm.elements.price).focus();
    return;
  }
  const name = westernDigits(manualItemForm.elements.name.value.trim()) || "صنف يدوي";
  const submit = $('[type="submit"]', manualItemForm);
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    if (await addToCart({ name, ...item }) && manualItemDialog.open) setManualItemOpen(false);
  } finally {
    submit.disabled = false;
  }
};
$("#clear-cart").onclick = () => {
  if (!saving && cart.size && window.confirm("إفراغ السلة الحالية؟")) {
    editCart(items => {
      items.clear();
      return true;
    });
  }
};

document.addEventListener("click", event => {
  const action = event.target.closest("button");
  if (!action) return;
  if (action.dataset.view) {
    if (dialog.contains(action)) dialog.close();
    if (action.dataset.view === "debts") {
      selectedProfile = undefined;
      if (view === "debts") renderDebts();
    }
    if (action.dataset.receiptFilter) {
      paymentFilter.value = action.dataset.receiptFilter;
      receiptSearch.value = "";
      receiptLimit = pageSize;
      if (view === "receipts") renderReceiptList();
    }
    showView(action.dataset.view);
  }
  if (action.dataset.edit) {
    const product = products.find(item => item.key === action.dataset.edit);
    if (product) {
      showRegistration();
      productScanner.openForm(product.barcode, product);
    }
  }
  if (action.dataset.step && !saving) {
    const entry = [...cart.entries()][Number(action.closest("[data-row]").dataset.row)];
    if (!entry) return;
    const [key] = entry;
    const direction = Number(action.dataset.step);
    editCart(items => {
      const item = items.get(key);
      if (!item) return false;
      const quantity = Math.min(9999, item.quantity + direction);
      if (quantity) items.set(key, { ...item, quantity });
      else items.delete(key);
      return true;
    });
  }
  if (action.dataset.receipt) {
    const receipt = receipts.find(item => item.id === Number(action.dataset.receipt));
    if (receipt) showReceipt(receipt);
  }
  if (action.dataset.openPayment) {
    const receipt = receipts.find(item => item.id === Number(action.dataset.openPayment));
    if (receipt && receiptState(receipt).balance > 0) showPayment(receipt);
  }
  if (action.dataset.paymentMethod) {
    const id = Number(action.closest(".payment-options").dataset.paymentReceipt);
    const receipt = receipts.find(item => item.id === id);
    if (receipt) {
      if (action.dataset.paymentMethod === "debt") showCustomerPicker({ receipt });
      else showLedgerForm(receipt, "payment", action.dataset.paymentMethod);
    }
  }
  if (action.dataset.ledgerAction) {
    const receipt = receipts.find(item => item.id === Number(action.dataset.bill));
    if (receipt) showLedgerForm(receipt, action.dataset.ledgerAction, action.dataset.entry);
  }
  if (action.dataset.debtAccount) showDebtProfile(action.dataset.debtAccount);
  if (action.hasAttribute("data-debt-back")) {
    selectedProfile = undefined;
    renderDebts();
    $("#debt-search").focus();
  }
  if (action.dataset.editDebtProfile) {
    const profile = profiles.get(action.dataset.editDebtProfile);
    if (profile) showProfileForm({ profile });
  }
  if (action.dataset.debtRepay) showDebtRepayment(action.dataset.debtRepay, Boolean(action.dataset.full));
  if (action.dataset.resumeSale) switchCart(action.dataset.resumeSale);
  if (action.hasAttribute("data-edit-price")) showPriceOverride(Number(action.dataset.editPrice));
  if (action.dataset.shareBill) {
    const receipt = receipts.find(item => item.id === Number(action.dataset.shareBill));
    if (receipt) shareReceipt(receipt);
  }
  if (action.hasAttribute("data-close")) dialog.close();
});

dialog.addEventListener("close", () => saleScanner.updatePause());
manualItemDialog.addEventListener("close", () => {
  manualItemForm.reset();
  updateWeightFields();
  saleScanner.updatePause();
  renderCart();
});
productDialog.addEventListener("close", () => {
  productCameraRequested = false;
  productScanner.close();
  saleScanner.updatePause();
  if (view === "sale") saleSearch.focus({ preventScroll: true });
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    saleScanner.camera.stop();
    productScanner.camera.stop();
  } else startVisibleCamera();
});
channels?.addEventListener("message", ({ data }) => {
  if (data === "products") refreshProducts();
  if (data === "receipts") refreshReceipts();
  if (data === "profiles") refreshProfiles();
  if (data === "register") refreshRegister();
});
renderCart();
renderReceipts();
refreshProducts();
refreshReceipts();
refreshProfiles();
refreshRegister();
startVisibleCamera();
if (!window.dukkanLiveReload && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
