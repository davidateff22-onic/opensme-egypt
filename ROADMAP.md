# Roadmap

This is a plan, not a promise. Priorities can change based on feedback from people who use the app. Items are grouped by milestone; within each milestone they are roughly in priority order.

## v0.1 — MVP ✅ (this release)

* Invoices with VAT, discounts, payments, numbering, print/PDF and Excel export
* Inventory with movements, weighted-average cost, reorder alerts and barcodes
* Manufacturing cost calculator with suggested pricing
* Production orders that consume materials and receive finished goods
* Arabic/English, RTL, EGP, responsive layout, local backup/restore
* Automated tests and GitHub Pages deployment

## v0.2 — Everyday completeness

* Suppliers and purchase invoices (stock in from a supplier with cost)
* Customer statements and receivables ageing (30/60/90 days)
* Amount in words on invoices (Arabic and English)
* Company logo upload on invoices
* Price lists and quick-add products on invoices
* Quotations (عروض أسعار) that convert to invoices
* CSV import for items and customers

## v0.3 — Reliability and data

* Optional storage in IndexedDB for larger datasets
* Automatic reminder to download a backup
* Offline install as a Progressive Web App (service worker)
* Audit log of changes
* End-to-end browser tests

## v0.4 — Manufacturing depth

* Multi-level bills of materials (sub-assemblies)
* Lot/batch numbers and expiry dates for raw materials and finished goods
* Actual vs planned cost variance per production order
* Machine/work-centre time and capacity planning

## Later / under discussion

* Optional self-hosted server for multi-user access and sync between devices
* Integration with the Egyptian Tax Authority e-invoice and e-receipt APIs (requires certificates and registration by each business; needs careful design and review)
* Simple general ledger, cash book and profit & loss report
* Additional currencies and countries (SAR, AED, JOD…) with their VAT rules
* More languages

Have an idea or need? Open an issue describing the business task you want to accomplish.
