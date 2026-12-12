# OpenSME Egypt

**Free, open-source invoicing, inventory and manufacturing costing for small manufacturers and businesses in Egypt and the Middle East.**
Arabic and English with full right-to-left support, Egyptian pound (EGP) amounts, and no server, account or paid service required.

[العربية ↓](#بالعربية)

> **Status: early MVP (v0.1.0).** Usable for day-to-day records in a single browser, but not yet a full accounting system. Please read [Limitations](#limitations) before relying on it.

---

## What it does

| Area | What works today |
|---|---|
| **Invoices** | Drafts with any number of lines, per-line discount and VAT (14% default, editable), automatic totals and VAT summary by rate, sequential numbers per year (`INV-2026-0001`) assigned only when an invoice is issued, payments (cash, bank transfer, InstaPay, mobile wallet, cheque), partial/paid/overdue status, cancel with stock return, duplicate, print / save as PDF, export to Excel. |
| **Inventory** | Raw materials, packaging and finished products; stock in, stock out and stock-count movements with a full history; weighted-average costing; reorder levels and low-stock alerts; search by name, SKU or barcode; Excel export of items and movements. |
| **Manufacturing cost calculator** | Cost per batch and per unit from materials (typed or linked to stock), labour hours × rate, fixed and percentage overhead, packaging per unit and waste %. Suggested selling price from a target margin, price with VAT, profit per unit, markup and a cost breakdown. Updates live as you type; Excel export. |
| **Production orders** | Plan a batch from a cost sheet, see material requirements and shortages, start (consumes materials from stock), complete (adds finished goods at the actual unit cost) or cancel (returns materials). |
| **Barcodes** | EAN-13 and Code 128 generated in the browser as SVG; printable label sheets; invoice numbers printed as Code 128 on the invoice. |
| **Dashboard** | Sales this month, money owed by customers (with overdue count), stock value, items to reorder, open production orders, six-month sales chart, recent invoices. |
| **Languages** | Arabic (default) and English, switchable at any time; RTL/LTR layouts; Western (123) or Arabic-Indic (١٢٣) digits. |
| **Your data** | Stored only in your browser (localStorage). Download a JSON backup and restore it on any device. A fictional sample company can be loaded to explore every feature. |

Works on phones, tablets and desktops (bottom navigation on mobile, sidebar on larger screens), and prints invoices on A4.

## Quick start

You need a modern browser. To run it locally you also need [Node.js](https://nodejs.org) 20 or newer (only for the tiny development server and the tests — there are **no npm packages to install**).

```bash
git clone https://github.com/davidateff22-onic/opensme-egypt.git
cd opensme-egypt
npm start            # serves the app at http://localhost:8080
```

Open <http://localhost:8080>, then choose **Load sample data** on the dashboard to explore, or go to **Settings** to enter your company details.

Any static web server works too (for example `python3 -m http.server 8080`). Opening `index.html` directly from disk (`file://`) will **not** work because browsers block ES modules there.

Full instructions, including publishing on GitHub Pages: **[docs/INSTALL.md](docs/INSTALL.md)**.

## Run the tests

```bash
npm test         # unit and integration tests (Node's built-in test runner)
npm run check    # syntax check of every source file + tests
```

Tests cover money rounding, validation, invoice/VAT maths, weighted-average stock costing, the cost calculator, production flows (including rollback when something fails), barcode encoding, the Excel writer, and that Arabic and English translations stay in sync.

## How it is built

* **No framework, no build step, no runtime dependencies.** Plain ES modules that run directly in the browser, which is why it can be hosted on GitHub Pages as-is.
* **Money is stored as integer piasters** (1 EGP = 100 piasters) and rounded once per line, so totals don't drift.
* **Business rules are pure functions** in `src/domain/` with no DOM access, so they are easy to test and reuse (for example in a future server or mobile app).
* **Every multi-step action is atomic.** Actions run inside a store transaction; if issuing an invoice fails because one item is out of stock, nothing changes and no invoice number is used.
* **Excel files are real `.xlsx` workbooks** written by a small built-in writer (with right-to-left sheets in Arabic). **PDFs** use the browser's print dialog ("Save as PDF"), which renders Arabic text correctly without bundling fonts.

```
index.html              App shell
assets/styles.css       All styles (logical properties for RTL/LTR)
src/
  app.js                Router and layout
  core/                 money, validation, i18n, store, ids
  domain/               invoices, inventory, costing, production, actions (use-cases)
  lib/                  barcode (EAN-13, Code 128), xlsx (zip + workbook)
  locales/              ar.js, en.js
  data/sampleData.js    Fictional demo company
  ui/                   DOM helpers, components and one module per screen
tests/                  node:test suites
scripts/                serve.mjs (dev server), check-syntax.mjs
```

## Limitations

Please be aware of these before using it for real records:

* **Not connected to the Egyptian Tax Authority (ETA) e-invoicing or e-receipt systems.** Invoices produced here are not submitted to the ETA and carry no ETA UUID, signature or QR code. Businesses that are required to issue e-invoices must still use the ETA system or an approved integrator.
* **Data lives in one browser.** Clearing browser data, private/incognito windows, or switching devices loses it unless you restore a backup. There is no multi-user access or sync yet.
* **Not a full accounting package**: no general ledger, purchase invoices, supplier accounts, withholding tax, or financial statements yet.
* The tax rates and invoice layout are generic defaults; check them against your own obligations. This software is provided under the MIT licence **without warranty**.

See the **[roadmap](ROADMAP.md)** for what is planned.

## Contributing

Contributions of all sizes are welcome — bug reports, translations, tests, features and documentation. Start with **[CONTRIBUTING.md](CONTRIBUTING.md)**.

## License

[MIT](LICENSE). All sample companies, people, tax numbers and addresses in this repository are fictional.

---

<div dir="rtl" lang="ar">

## بالعربية

**OpenSME مصر** برنامج مجاني ومفتوح المصدر لإصدار الفواتير وإدارة المخزون وحساب تكلفة الإنتاج، مصمم للمصانع والورش والشركات الصغيرة في مصر والشرق الأوسط. يعمل بالعربية والإنجليزية مع دعم كامل للكتابة من اليمين لليسار، والمبالغ بالجنيه المصري، ولا يحتاج إلى خادم أو حساب أو اشتراك مدفوع.

### المزايا الحالية

* **الفواتير:** مسودات ببنود متعددة، خصم وضريبة قيمة مضافة لكل بند (١٤٪ افتراضياً وقابلة للتعديل)، ترقيم متسلسل سنوي يُعطى عند الإصدار فقط، تسجيل الدفعات (نقداً، تحويل بنكي، إنستاباي، محفظة، شيك)، متابعة المتأخرات، الإلغاء مع إرجاع المخزون، الطباعة والحفظ PDF، والتصدير إلى Excel.
* **المخزون:** خامات ومواد تعبئة ومنتجات تامة، حركات وارد ومنصرف وجرد بسجل كامل، متوسط التكلفة المرجح، حد إعادة الطلب وتنبيهات النقص.
* **حساب التكلفة:** تكلفة التشغيلة والوحدة من الخامات والعمالة والمصروفات غير المباشرة والتعبئة ونسبة الهالك، مع سعر بيع مقترح حسب هامش الربح وسعر شامل الضريبة.
* **أوامر الإنتاج:** تخطيط تشغيلة، عرض الخامات المطلوبة والعجز، صرف الخامات عند البدء، وإضافة المنتج التام للمخزون بالتكلفة الفعلية عند الانتهاء.
* **الباركود:** EAN-13 و Code 128 وطباعة ملصقات.
* **لوحة تحكم** بالمبيعات والمستحقات وقيمة المخزون والأصناف الناقصة.

### التشغيل

```bash
git clone https://github.com/davidateff22-onic/opensme-egypt.git
cd opensme-egypt
npm start
```

ثم افتح <http://localhost:8080>. التفاصيل الكاملة والنشر على GitHub Pages في [docs/INSTALL.md](docs/INSTALL.md).

### تنبيهات مهمة

* البرنامج **غير مربوط بمنظومة الفاتورة الإلكترونية أو الإيصال الإلكتروني لمصلحة الضرائب المصرية**. الشركات الملزمة بالفاتورة الإلكترونية يجب أن تستخدم منظومة المصلحة أو مزوداً معتمداً.
* البيانات محفوظة في المتصفح فقط؛ نزّل نسخة احتياطية بانتظام.
* البرنامج مقدم بترخيص MIT **بدون أي ضمان**. جميع الشركات والأسماء والأرقام في البيانات التجريبية وهمية.

</div>
