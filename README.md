# دكّان · Dukkan POS

[Open the HTTPS demo on your phone or computer](https://malikahed.github.io/dukkan-pos/).

Run `npm start` and open http://localhost:4177. Node.js 20+ is required. The app includes the scanner and fonts locally.

- The camera preview opens in **البيع** and when **منتج جديد** opens barcode registration. Tap **قراءة الباركود** to read one barcode. Enter the name and price in shekels for a new product. The browser may ask for camera permission on the first visit.
- Read the barcode symbol inside the guide or use **كتابة الباركود** to type its number. Use **الكاميرا** to switch cameras when the browser exposes more than one. Barcode scanning runs on the device and works offline.
- On supported cameras, turn on **تثبيت التركيز** to lock close focus. The slider starts near 15 cm when the camera reports distances, or shows lens position when it reports device units. Some cameras offer **تركيز لمرة واحدة** for a single autofocus sweep. Tap again to return to continuous autofocus.
- Choose **مسح من صورة** to use the phone's camera or select a barcode photo when live focus is difficult. The app reads the photo on the device. The demo keeps shop records in that browser's storage, separate from a local installation.
- **بدون باركود** saves a reusable catalog product by name and price. Find it by name from the sales search to add it to a basket.
- **البيع** adds known barcodes to the basket. **إضافة صنف** lets you add a one-off item, save a reusable product and add it to the basket, or sell by weight. Tap an item name to change its price for the current sale. The app saves active and parked baskets on the device. **متابعة للدفع** saves the bill and opens payment choices.
- **الفواتير** shows receipts saved on that browser. Products and receipts are stored in IndexedDB on the browser and site address you use. Keep the same address and browser profile for your shop records.
- Choose **الدفع** for cash, a transfer, or **دين**. For cash, enter the amount received to see the change. If you keep the change for the customer, record it on the bill and settle it later. For a transfer, enter the amount and optional reference. Choose **بانتظار التحقق** if you cannot verify it in the shop's receiving account. Use **مراجعة الحوالة** to confirm or cancel it before recording another payment.
- **دين** moves the bill's unpaid amount to a customer identified by name or phone number. In **الديون**, choose **دفعة جزئية** or **تسديد الكل**. Cash is preselected and you can change the payment method. Repayments clear the oldest bills first. **سجل الحساب** shows the original bills and repayments. Under **خيارات الفاتورة**, use **إرجاع صنف** to record a return and, when you've paid the customer back, record the refund in the same step.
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
