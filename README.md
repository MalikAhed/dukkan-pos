# دكّان · Dukkan POS

Dukkan is built for small shops in Gaza that still track prices, sales, and customer debts in paper notebooks. A dedicated laser barcode scanner can be hard to get, and checkout software with an English-only interface can be hard to use.

Dukkan turns a phone into an Arabic checkout system. Shopkeepers scan barcodes with the phone camera to look up prices and record sales and debts without an internet connection. Records stay on the device in IndexedDB.

[Open the HTTPS demo on your phone or computer](https://malikahed.github.io/dukkan-pos/).

## Run and test

Use Node.js 20+ and open http://127.0.0.1:4177 after starting the server. The repository includes the scanner, fonts and browser modules. There is no build or package installation step.

```sh
node --test
npm start
```

The tests cover camera focus with simulated hardware, printed-digit fixtures, partial payments, transfer confirmation, returns, customer debt and backup conflicts. The Pages workflow runs them before deployment. Physical camera behavior still needs a phone check.

## How checkout works

- [Storage](dist/data.js) commits the receipt, customer and replacement basket together in IndexedDB. The register version prevents a second tab from checking out a stale basket.
- [The ledger](dist/ledger.js) replays payments, returns and corrections in integer agorot. A transfer above the outstanding balance requires explicit confirmation. Dukkan records what the cashier confirms and has no connection to a payment provider.
- [Backup restore](dist/restore.js) compares the original sale and shared ledger entries before extending a receipt. Matching drafts for completed sales are removed. Conflicting changes stop the import and leave local records intact.
- [The interface](dist/app.js) builds the product and receipt tables when opened, 50 rows at a time. Searches and payment totals include all matching records. The current implementation still loads the full store into memory.
- [The service worker](dist/sw.js) caches the app and scanner for offline use. Add new runtime files to its list and change the cache version when editing the app.

## Try an offline sale

Use a fresh browser profile for sample data. Open the app online once, switch offline, then reload. Add a manual item for ₪2.50, choose a test customer and enter a ₪3 digital transfer. The additional ₪0.50 should require a separate confirmation. Change the amount back to ₪2.50 and record it. Reload offline and check the paid receipts tab.

## Shop guide

- The camera preview opens in **البيع** and when **منتج جديد** opens barcode registration. Tap **قراءة الباركود** to read one barcode. Enter the name and price in shekels for a new product. The browser may ask for camera permission on the first visit.
- Read the barcode symbol inside the guide or search by product name. Tap the switch-camera icon inside the preview when the browser exposes more than one camera. Barcode scanning runs on the device and works offline.
- On supported cameras, drag **مسافة التركيز** to apply and lock a focus distance. Dukkan checks the camera's reported settings and remembers the confirmed lock for that camera in the same browser. **تركيز تلقائي** releases the lock where the camera supports it. A webcam that reports raw lens positions shows a percentage. [W3C Image Capture camera settings](https://w3c.github.io/mediacapture-image/#mediatracksettings).
- **بدون باركود** saves a reusable catalog product by name and price. Find it by name from the sales search to add it to a basket.
- **البيع** adds known barcodes to the basket. **إضافة صنف** lets you add a one-off item, save a reusable product and add it to the basket, or sell by weight. Tap an item name to change its price for the current sale. The app saves active and parked baskets on the device. **متابعة للدفع** asks you to select a customer before saving the bill and opening payment choices. Enter the name and phone for a new customer, or look up an existing customer by either field.
- **الفواتير** shows receipts saved on that browser. Products and receipts are stored in IndexedDB on the browser and site address you use. Keep the same address and browser profile for your shop records.
- Choose **الدفع** for cash, a transfer, or **دين**. For cash, enter the amount received to see the change. If you keep the change for the customer, record it on the bill and settle it later. For a transfer, enter the amount and optional reference. Choose **بانتظار التحقق** if you cannot verify it in the shop's receiving account. Use **مراجعة الحوالة** to confirm or cancel it before recording another payment.
- **دين** adds the bill's unpaid amount to the customer's debt. In **الزبائن**, look up a customer by name or phone to see all their bills and debt repayments. **دفعة جزئية** and **تسديد الكل** apply payments to the oldest debts first. Under **خيارات الفاتورة**, use **إرجاع صنف** to record a return and, when you've paid the customer back, record the refund in the same step.
- The sales screen has separate **بانتظار الدفع** and **الفواتير المدفوعة** tabs. **الإحصائيات** and **الحسابات** show basic totals and are available under **المزيد** on a phone.
- **طريقة الدفع** filters bills and shows the corresponding total. **الوردية** reconciles cash and provider totals by Gaza business date. **نسخ احتياطي** at the top of the app downloads a copy of this browser's shop records. Find the file in downloads or the files app, and keep the same password for restoring on a replacement phone.
- Payment logos come from the providers' websites and app listing. [Bank of Palestine](https://www.bankofpalestine.com/), [PalPay](https://www.palpay.ps/ar), [Jawwal Pay](https://play.google.com/store/apps/details?hl=en-US&id=ps.Jawwal.JawwalPayNewPlus).

Use `npm run dev` while editing the app to refresh open browsers automatically. Use a separate origin or port for the installed production app and live development.

## Camera on a phone

A phone browser requires a trusted HTTPS address to access its camera over Wi-Fi. To serve the app on your local network, use a certificate trusted by the phone and valid for your computer’s local IP address or hostname.

```sh
npm start -- --host 0.0.0.0 --cert /path/to/cert.pem --key /path/to/key.pem
```

On the same Wi-Fi network, open `https://<computer-local-address>:4177` on the phone and allow camera access. This address has its own product and receipt storage in the phone's browser.

## Offline use and a future subdomain

Open the production app over trusted HTTPS before going offline. Add it to the phone's Home Screen. The first visit prepares the interface, fonts, logos, and scanner for offline use. After that, the phone can reopen Dukkan and record sales without a running laptop. Check this once with airplane mode before using the phone at the counter.

A hosted HTTPS address gives each phone access to the app. A cashier login and a shared ledger require a server-side account and synchronization setup. The current backup and device records are specific to this browser and address. Export a backup before switching addresses.
