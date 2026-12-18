# 2M Electronics — Sales, Repair & Inventory System (Demo)

**Live demo:** https://2m-electronics-demo.vercel.app

Arabic (RTL) point-of-sale, repair-tracking and inventory system built for an electronics repair shop and used daily in production. This repository is a **demo build** with fictional data: it opens without a login and needs no Firebase project.

## Features

- Repair tickets from intake to delivery: status timeline, deposits, discounts and WhatsApp message templates
- Sales invoices and payments, customers and suppliers, purchases, expenses
- Stock movements and inventory summary
- Dashboard and reports with charts and Excel export
- Barcode / QR labels with camera scanning, and print layouts for thermal printers
- User roles and an audit log
- Installable as a PWA

## How the demo works

The real Next.js API route handlers run unchanged on an in-memory Firestore replacement (`src/lib/demo/fake-firestore.ts`). On the first request, `src/lib/demo/seed.ts` fills it by calling those same route handlers with about 45 days of fictional customers, repairs, invoices and expenses. Authentication is stubbed so every visitor is the demo admin. Data resets when the server restarts.

## Run locally

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`. No environment variables are needed for the demo.

## Tech

Next.js · React · TypeScript · Tailwind CSS · Zod · SWR · Recharts · ExcelJS · ZXing / bwip-js · Firebase / Cloud Firestore and FCM (production) · Vercel

---

Built by **Kareem Mousa** — [portfolio](https://kareem-portfolio-liart.vercel.app)
