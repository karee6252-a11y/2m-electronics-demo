import "server-only";

/**
 * DEMO BUILD: fills the in-memory database with fictional data by calling the
 * app's own API handlers, so every derived number (stock, balances, daily
 * stats, notifications, audit log) is produced by the real business logic.
 * Records are spread over the last ~45 days with a simulated clock.
 */

import { fakeDb } from "./fake-firestore";

let seeding = false;
let done: Promise<void> | null = null;

export function ensureDemoSeed(): Promise<void> {
  if (seeding) return Promise.resolve();
  if (!done) {
    done = runSeed().catch((error) => {
      console.error("[demo seed failed]", error);
    });
  }
  return done;
}

/* ------------------------------ fake clock ------------------------------ */

const RealDate = Date;
let offsetMs = 0;
function installClock() {
  class FakeDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(RealDate.now() + offsetMs);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      else super(...(args as [any]));
    }
    static now() { return RealDate.now() + offsetMs; }
  }
  globalThis.Date = FakeDate as DateConstructor;
}
function uninstallClock() {
  globalThis.Date = RealDate;
  offsetMs = 0;
}
/** set the simulated "now" to N days ago at a given Cairo hour */
function at(daysAgo: number, hour = 12, minute = 0) {
  const d = new RealDate(RealDate.now());
  d.setUTCHours(hour - 2, minute, 0, 0); // Cairo ≈ UTC+2
  const target = d.getTime() - daysAgo * 86_400_000;
  offsetMs = Math.min(0, target - RealDate.now());
}

/* ------------------------------ api helper ------------------------------ */

type Handler = (request: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call<T = { id: string }>(handler: Handler, body: unknown, id?: string): Promise<T> {
  const request = new Request("http://demo.local/api", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer demo" },
    body: JSON.stringify(body),
  });
  const response = await handler(request, { params: Promise.resolve(id ? { id } : {}) });
  const json = (await response.json()) as { ok: boolean; data?: T; error?: { message: string } };
  if (!json.ok) throw new Error(`seed step failed: ${json.error?.message}`);
  return json.data as T;
}

/* ------------------------------- the data ------------------------------- */

const pick = <T,>(arr: T[], i: number) => arr[i % arr.length];

const CUSTOMERS = [
  ["أحمد سمير عبد الله", "01012345601"], ["محمود حسن علي", "01123456702"], ["منى إبراهيم فؤاد", "01234567803"],
  ["كريم عادل منصور", "01512345604"], ["سارة محمد الشريف", "01098765405"], ["عمرو خالد يوسف", "01187654306"],
  ["هبة طارق سليمان", "01276543207"], ["يوسف أشرف كمال", "01065432108"], ["نورهان أيمن رشدي", "01154321009"],
  ["مصطفى جمال حافظ", "01243210910"], ["ريم وائل عزت", "01032109811"], ["إسلام فتحي زكي", "01121098712"],
  ["دينا سامح لطفي", "01510987613"], ["حازم شريف بدر", "01009876514"], ["شيماء عاطف نصر", "01198765415"],
  ["علي رضا مختار", "01287654316"], ["مروان هشام صبري", "01076543217"], ["ياسمين حمدي فرج", "01165432118"],
];

const SUPPLIERS = [
  { name: "الدلتا لقطع غيار الشاشات", phone: "0502345671", address: "المنصورة - شارع الجيش" },
  { name: "النور للإلكترونيات", phone: "0223456782", address: "القاهرة - شارع عبد العزيز" },
  { name: "مؤسسة الأمل للتوريدات", phone: "0403456793", address: "طنطا - شارع البحر" },
];

// name, category, brand, cost, wholesale, sale, minQty
const PRODUCTS: [string, string, string, number, number, number, number][] = [
  ["شاشة سامسونج 43 بوصة LED بانل", "شاشات", "Samsung", 2600, 2900, 3400, 2],
  ["شاشة LG 32 بوصة بانل", "شاشات", "LG", 1700, 1900, 2300, 2],
  ["باك لايت 43 بوصة (طقم)", "باك لايت", "عام", 280, 330, 450, 5],
  ["باك لايت 55 بوصة (طقم)", "باك لايت", "عام", 420, 480, 650, 4],
  ["باك لايت 32 بوصة (طقم)", "باك لايت", "عام", 180, 210, 300, 6],
  ["بور سبلاي سامسونج 43-50", "بور", "Samsung", 520, 590, 800, 3],
  ["بور سبلاي LG 32-43", "بور", "LG", 430, 480, 650, 3],
  ["مين بورد توشيبا 43 سمارت", "بوردات", "Toshiba", 950, 1050, 1400, 2],
  ["تي كون 55 بوصة", "بوردات", "عام", 380, 430, 600, 2],
  ["ريموت سامسونج سمارت أصلي", "إكسسوارات", "Samsung", 140, 170, 250, 8],
  ["ريموت يونيفرسال", "إكسسوارات", "عام", 45, 60, 90, 15],
  ["حامل حائط 32-55 بوصة", "إكسسوارات", "عام", 160, 190, 280, 6],
  ["حامل حائط متحرك 43-75", "إكسسوارات", "عام", 420, 480, 650, 3],
  ["كابل HDMI 2 متر", "كابلات", "عام", 35, 45, 75, 20],
  ["كابل HDMI 5 متر", "كابلات", "عام", 70, 85, 130, 10],
  ["رسيفر HD مع واي فاي", "رسيفرات", "Echolink", 520, 580, 750, 4],
  ["شاشة شاومي 43 بوصة 4K (جديدة)", "شاشات جديدة", "Xiaomi", 9800, 10400, 11500, 1],
  ["شاشة تورنيدو 32 بوصة HD (جديدة)", "شاشات جديدة", "Tornado", 5200, 5600, 6300, 1],
];

const DEVICES: [string, string, string][] = [
  ["شاشة سامسونج 43 بوصة", "Samsung", "UA43T5300"], ["شاشة LG 55 بوصة", "LG", "55UQ7500"],
  ["شاشة توشيبا 50 بوصة", "Toshiba", "50U5965"], ["شاشة شارب 32 بوصة", "Sharp", "2T-C32BB"],
  ["شاشة تورنيدو 43 بوصة", "Tornado", "43ES9500E"], ["شاشة شاومي 55 بوصة", "Xiaomi", "L55M6"],
  ["شاشة سامسونج 65 بوصة", "Samsung", "UA65AU7000"], ["شاشة LG 43 بوصة", "LG", "43LM6370"],
  ["شاشة TCL 50 بوصة", "TCL", "50P635"], ["شاشة يونيون إير 32 بوصة", "Unionaire", "M32UA"],
];
const FAULTS = [
  "الشاشة بتشتغل صوت من غير صورة", "خطوط رأسية في الشاشة", "الشاشة مش بتفتح خالص - اللمبة الحمراء بس",
  "إضاءة ضعيفة في نص الشاشة", "الشاشة بتفصل وتفتح لوحدها", "مشكلة في الواي فاي والسمارت",
  "الصورة مهزوزة وفيها ألوان غلط", "الريموت مش بيستجيب ومخرج HDMI بايظ",
];
const SERVICES = ["تغيير باك لايت", "صيانة بور سبلاي", "تغيير تي كون", "سوفت وير وتحديث", "صيانة مين بورد", "تغيير شاشة بانل"];
const COSTS = [650, 900, 750, 350, 1200, 3600, 500, 850];

async function runSeed() {
  seeding = true;
  installClock();
  try {
    type M = Record<string, Handler>;
    const [customers, suppliers, products, purchases, repairs, status, deliver, invoices, payments, expenses, users, faults] = (await Promise.all([
      import("@/app/api/customers/route"),
      import("@/app/api/suppliers/route"),
      import("@/app/api/products/route"),
      import("@/app/api/purchases/route"),
      import("@/app/api/repairs/route"),
      import("@/app/api/repairs/[id]/status/route"),
      import("@/app/api/repairs/[id]/deliver/route"),
      import("@/app/api/invoices/route"),
      import("@/app/api/payments/route"),
      import("@/app/api/expenses/route"),
      import("@/app/api/users/route"),
      import("@/app/api/repairs/[id]/faults/route"),
    ])) as unknown as M[];

    // profile docs for the demo admin and a sales user
    await fakeDb.collection("users").doc("demo-admin").set({
      name: "مدير النظام (ديمو)", email: "demo@2m-demo.local", role: "admin", active: true, createdAt: new Date(),
    });
    at(44, 10);
    await call(users.POST, { name: "مصطفى (مبيعات)", email: "sales@2m-demo.local", password: "demo-password-1", role: "sales" });

    at(44, 11);
    const supplierIds: string[] = [];
    for (const s of SUPPLIERS) supplierIds.push((await call(suppliers.POST, { ...s, totalPurchases: 0, paid: 0 })).id);

    const productIds: string[] = [];
    for (const [i, [name, category, brand, cost, wholesale, sale, min]] of PRODUCTS.entries()) {
      at(44, 12, i);
      productIds.push(
        (await call(products.POST, {
          name, category, brand, unit: "قطعة", quantity: 0, minQuantity: min,
          costPrice: cost, wholesalePrice: wholesale, salePrice: sale,
          supplierId: supplierIds[i % 3], location: `رف ${1 + (i % 6)}`,
        })).id,
      );
    }

    // purchase invoices put stock in
    const buy = async (day: number, sup: number, lines: [number, number][], paidRatio: number) => {
      at(day, 13);
      const total = lines.reduce((t, [p, q]) => t + PRODUCTS[p][3] * q, 0);
      await call(purchases.POST, {
        requestId: `seed-purchase-${day}-${sup}`, supplierId: supplierIds[sup], supplierInvoiceNumber: `INV-${3400 + day}`,
        items: lines.map(([p, q]) => ({ productId: productIds[p], quantity: q, unitCost: PRODUCTS[p][3] })),
        paid: Math.round(total * paidRatio), paymentMethod: "نقدي", updateCostPrice: true,
      });
    };
    await buy(43, 0, [[0, 3], [1, 3], [2, 12], [3, 8], [4, 14], [8, 4]], 1);
    await buy(42, 1, [[5, 6], [6, 6], [7, 4], [9, 20], [10, 30], [13, 40], [14, 20]], 0.7);
    await buy(40, 2, [[11, 12], [12, 6], [15, 8], [16, 2], [17, 3]], 0.5);
    await buy(18, 0, [[2, 10], [3, 6], [4, 8]], 1);

    const customerIds: string[] = [];
    for (const [i, [name, phone]] of CUSTOMERS.entries()) {
      at(41 - Math.floor(i * 2.2), 11, i);
      customerIds.push((await call(customers.POST, { name, phone, address: pick(["المنصورة", "طلخا", "ميت غمر", "السنبلاوين", "دكرنس"], i) })).id);
    }

    // repairs, with status changes and deliveries over time
    const flow = ["تحت الفحص", "قيد الصيانة", "تم الإصلاح", "جاهز للاستلام"] as const;
    for (let i = 0; i < 26; i++) {
      const day = Math.max(0, 38 - Math.floor(i * 1.5));
      at(day, 11 + (i % 7), (i * 13) % 60);
      const [deviceType, brand, model] = pick(DEVICES, i);
      const est = pick(COSTS, i);
      const repair = await call(repairs.POST, {
        customer: { id: customerIds[i % customerIds.length] },
        device: {
          deviceType, brand, model, serial: `SN${(482931 + i * 7717).toString(36).toUpperCase()}`,
          screenCondition: pick(["جيدة", "متوسطة", "ممتازة"] as const, i), bodyCondition: "جيدة",
          hasCharger: false, hasCable: i % 2 === 0, hasBox: false, accessories: i % 3 === 0 ? "ريموت" : "",
        },
        faultDescription: pick(FAULTS, i), serviceName: pick(SERVICES, i),
        estimatedCost: est, deposit: i % 3 === 0 ? 200 : 0, depositMethod: "نقدي", print: false,
      });

      // how far each repair got
      const stage = i >= 22 ? i - 22 : i % 9 === 4 ? 9 : 6; // newest ones stay early, one "not repaired"
      if (stage === 9) {
        at(Math.max(0, day - 1), 15);
        await call(status.POST, { status: "تحت الفحص" }, repair.id);
        await call(status.POST, { status: "لم يتم الإصلاح", note: "القطعة غير متوفرة في السوق" }, repair.id);
        continue;
      }
      for (let s = 0; s < Math.min(stage, flow.length); s++) {
        at(Math.max(0, day - Math.floor(s / 2)), 13 + s, 10);
        await call(status.POST, { status: flow[s] }, repair.id);
      }
      if (i === 7) await call(faults.POST, { text: "مخرج HDMI 2 محتاج تغيير" }, repair.id);
      if (stage >= 6 && i % 5 !== 1) {
        at(Math.max(0, day - 3), 17, 30);
        const final = est + (i % 4 === 0 ? 100 : 0);
        await call(deliver.POST, {
          finalCost: final, discount: i % 6 === 0 ? 50 : 0,
          amountPaid: Math.max(0, final - (i % 6 === 0 ? 50 : 0) - (i % 3 === 0 ? 200 : 0) - (i % 7 === 3 ? 300 : 0)),
          paymentMethod: pick(["نقدي", "محفظة إلكترونية", "نقدي", "بطاقة"] as const, i), print: false,
        }, repair.id);
      }
    }

    // walk-in and customer sales
    for (let i = 0; i < 34; i++) {
      const day = Math.max(0, 39 - Math.floor(i * 1.2));
      at(day, 12 + (i % 8), (i * 17) % 60);
      const lines = [
        { type: "product", productId: productIds[pick([9, 10, 13, 2, 11, 14, 4, 15, 5, 3], i)], quantity: 1 + (i % 2), unitPrice: 0, discount: 0 },
      ];
      const extra = productIds[pick([13, 10, 9], i)];
      if (i % 3 === 0 && lines[0].productId !== extra) lines.push({ type: "product", productId: extra, quantity: 1, unitPrice: 0, discount: 0 });
      if (i % 11 === 5) lines.push({ type: "product", productId: productIds[16 + (i % 2)], quantity: 1, unitPrice: 0, discount: 0 });
      for (const line of lines) line.unitPrice = PRODUCTS[productIds.indexOf(line.productId)][5];
      const total = lines.reduce((t, l) => t + l.unitPrice * l.quantity, 0);
      const credit = i % 8 === 2;
      const customer = i % 3 === 1 ? { customerName: pick(["عميل نقدي", "زبون محل"], i) } : { customerId: customerIds[(i * 5) % customerIds.length] };
      const inv = await call<{ id: string }>(invoices.POST, {
        ...customer, items: lines, discount: i % 9 === 0 ? 20 : 0,
        amountPaid: credit ? Math.round(total / 2) : total - (i % 9 === 0 ? 20 : 0),
        paymentMethod: pick(["نقدي", "نقدي", "محفظة إلكترونية", "بطاقة", "تحويل بنكي"] as const, i), print: false, confirmOverpay: true,
      });
      if (credit && i < 26) {
        at(Math.max(0, day - 4), 16);
        await call(payments.POST, { refType: "فاتورة", refId: inv.id, amount: Math.round(total / 4), method: "نقدي", notes: "دفعة من الباقي" });
      }
    }

    // expenses
    const EXP: [string, string, number, number][] = [
      ["إيجار المحل - الشهر", "إيجار", 6500, 40], ["فاتورة كهرباء", "مرافق", 1350, 33], ["مرتب فني مساعد", "مرتبات", 5000, 30],
      ["شحن قطع غيار من القاهرة", "نقل وشحن", 280, 27], ["أدوات لحام وقصدير", "أدوات", 420, 22], ["إنترنت المحل", "مرافق", 450, 19],
      ["بوكس كرتون وتغليف", "مستلزمات", 160, 14], ["مواصلات توصيل شاشة لعميل", "نقل وشحن", 150, 9], ["إيجار المحل - الشهر", "إيجار", 6500, 10],
      ["بكرة ورق طابعة فواتير", "مستلزمات", 95, 4], ["صيانة تكييف المحل", "صيانة", 600, 2],
    ];
    for (const [title, category, amount, day] of EXP) {
      at(day, 18);
      await call(expenses.POST, { title, category, amount });
    }
  } finally {
    uninstallClock();
    seeding = false;
  }
}
