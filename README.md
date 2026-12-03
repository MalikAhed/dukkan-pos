# دكّان · Dukkan POS

[Open the HTTPS demo on your phone or computer](https://malikahed.github.io/dukkan-pos/).

Run `npm start` and open http://localhost:4177. Node.js 20+ is required. The app includes the scanner and fonts locally.

- The camera starts automatically in **البيع** and when **منتج جديد** opens barcode registration. Scan a barcode, enter the name and price in shekels, and choose **حفظ ومسح التالي**. The browser may ask for camera permission on the first visit.
- The camera reads barcode symbols and their printed digits in both screens, including upside down. Keep the full number inside the guide when a label is damaged. Use **الكاميرا** to switch cameras when the browser exposes more than one. Both readers run on the device and work offline.
- On supported cameras, turn on **تثبيت التركيز** to lock close focus. The slider starts near 15 cm when the camera reports distances, or shows lens position when it reports device units. Some cameras offer **تركيز لمرة واحدة** for a single autofocus sweep. Tap again to return to continuous autofocus.
- Choose **مسح من صورة** to use the phone's camera or select a barcode photo when live focus is difficult. The app reads the photo on the device. The demo keeps shop records in that browser's storage, separate from a local installation.
- **بدون باركود** saves a reusable catalog product by name and price. Find it by name from the sales search to add it to a basket.
- **البيع** adds known barcodes to the basket. Use **إضافة صنف** for a one-off item and **بيع بالوزن** for goods sold by weight. Tap an item name to change its price for the current sale. The app saves active and parked baskets on the device. **إتمام البيع** saves the bill and clears the basket for the next sale.
- **الفواتير** shows receipts saved on that browser. Products and receipts are stored in IndexedDB on the browser and site address you use. Keep the same address and browser profile for your shop records.
- Choose **الدفع** for cash, a transfer, or **دين**. For cash, enter the amount received to see the change. If you keep the change for the customer, record it on the bill and settle it later. For a transfer, enter the amount and optional reference. Choose **بانتظار التحقق** if you cannot verify it in the shop's receiving account. A bill can have multiple payments. Use the full bill to verify or correct a payment, or record a return or refund.
- **دين** moves the bill's unpaid amount to an existing customer or a new profile with an optional name and phone number. In **الديون**, choose **دفعة جزئية** or **تسديد الكل**. Cash is preselected and you can change the payment method. Repayments clear the oldest bills first. **سجل الحساب** shows the original bills and repayments. **خيارات الفاتورة** contains actions such as **إرجاع صنف**.
- The sales screen has separate **بانتظار الدفع** and **الفواتير المدفوعة** tabs. **الإحصائيات** and **الحسابات** show basic totals and are available under **المزيد** on a phone.
- **طريقة الدفع** filters bills and shows the corresponding total. **الوردية** reconciles cash and provider totals by Gaza business date. **نسخ احتياطي** downloads a password-protected copy of this browser's shop records and can merge that copy into a replacement phone. Keep the password with your own records.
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
