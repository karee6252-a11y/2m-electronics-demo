import { z } from "zod";

import { PAYMENT_METHODS, REPAIR_STATUSES, STOCK_MOVEMENT_TYPES } from "./types";

/** رسائل التحقق كلها بالعربية لأنها تُعرض مباشرة للمستخدم. */

const requiredText = (label: string, max = 200) =>
  z
    .string({ message: `${label} مطلوب.` })
    .trim()
    .min(1, `${label} مطلوب.`)
    .max(max, `${label} طويل جدًا.`);

const optionalText = (max = 500) =>
  z.string().trim().max(max, "النص طويل جدًا.").optional().or(z.literal("")).transform((value) => value || undefined);

const phoneSchema = z
  .string({ message: "رقم الهاتف مطلوب." })
  .trim()
  .min(6, "رقم الهاتف غير صحيح.")
  .max(25, "رقم الهاتف غير صحيح.");

const optionalPhone = z
  .string()
  .trim()
  .max(25, "رقم الهاتف غير صحيح.")
  .optional()
  .or(z.literal(""))
  .transform((value) => value || undefined);

const optionalEmail = z
  .string()
  .trim()
  .email("البريد الإلكتروني غير صحيح.")
  .optional()
  .or(z.literal(""))
  .transform((value) => value || undefined);

const money = (label: string) =>
  z
    .number({ message: `${label} يجب أن يكون رقمًا.` })
    .min(0, `${label} لا يمكن أن يكون سالبًا.`)
    .max(100_000_000, `${label} كبير جدًا.`);

const optionalMoney = (label: string) => money(label).optional().default(0);

const quantity = (label: string) =>
  z
    .number({ message: `${label} يجب أن تكون رقمًا.` })
    .int(`${label} يجب أن تكون رقمًا صحيحًا.`)
    .min(0, `${label} لا يمكن أن تكون سالبة.`)
    .max(1_000_000, `${label} كبيرة جدًا.`);

const isoDate = z
  .string()
  .trim()
  .optional()
  .or(z.literal(""))
  .transform((value) => value || undefined)
  .refine((value) => !value || !Number.isNaN(Date.parse(value)), "التاريخ غير صحيح.");

/* ------------------------------ العملاء ------------------------------ */

export const customerSchema = z.object({
  name: requiredText("اسم العميل", 120),
  phone: phoneSchema,
  phone2: optionalPhone,
  email: optionalEmail,
  address: optionalText(250),
  notes: optionalText(1000),
});

export const customerUpdateSchema = customerSchema.partial();

/* ------------------------------ الأجهزة ------------------------------ */

const conditionSchema = z
  .enum(["ممتازة", "جيدة", "متوسطة", "ضعيفة", "تالفة"], { message: "الحالة غير صحيحة." })
  .optional();

export const deviceSchema = z.object({
  customerId: requiredText("العميل", 64),
  deviceType: requiredText("نوع الجهاز", 80),
  category: optionalText(80),
  brand: optionalText(80),
  model: optionalText(80),
  serial: optionalText(80),
  imei: optionalText(40),
  color: optionalText(40),
  bodyCondition: conditionSchema,
  screenCondition: conditionSchema,
  batteryCondition: conditionSchema,
  hasCharger: z.boolean().default(false),
  hasCable: z.boolean().default(false),
  hasBox: z.boolean().default(false),
  accessories: optionalText(300),
  description: optionalText(1000),
  notes: optionalText(1000),
});

export const deviceUpdateSchema = deviceSchema.partial().omit({ customerId: true });

/* ------------------------------ الصيانة ------------------------------ */

export const repairCreateSchema = z
  .object({
    customer: z
      .object({
        id: z.string().trim().optional(),
        name: optionalText(120),
        phone: optionalPhone,
        phone2: optionalPhone,
        address: optionalText(250),
      })
      .refine((value) => Boolean(value.id) || Boolean(value.name && value.phone), {
        message: "يجب اختيار عميل موجود أو إدخال اسم العميل ورقم هاتفه.",
      }),
    device: z.object({
      id: z.string().trim().optional(),
      deviceType: optionalText(80),
      category: optionalText(80),
      brand: optionalText(80),
      model: optionalText(80),
      serial: optionalText(80),
      imei: optionalText(40),
      color: optionalText(40),
      bodyCondition: conditionSchema,
      screenCondition: conditionSchema,
      batteryCondition: conditionSchema,
      hasCharger: z.boolean().default(false),
      hasCable: z.boolean().default(false),
      hasBox: z.boolean().default(false),
      accessories: optionalText(300),
    }),
    faultDescription: requiredText("وصف العطل", 1500),
    serviceName: optionalText(120),
    conditionOnReceive: optionalText(700),
    customerNotes: optionalText(1000),
    technicianNotes: optionalText(1000),
    estimatedCost: optionalMoney("التكلفة التقديرية"),
    deposit: optionalMoney("العربون"),
    depositMethod: z.enum(PAYMENT_METHODS).optional(),
    expectedDeliveryAt: isoDate,
    print: z.boolean().default(true),
  })
  .refine((value) => Boolean(value.device.id) || Boolean(value.device.deviceType), {
    message: "يجب اختيار جهاز موجود أو إدخال نوع الجهاز.",
    path: ["device", "deviceType"],
  })
  .refine((value) => value.deposit <= value.estimatedCost || value.estimatedCost === 0, {
    message: "العربون أكبر من التكلفة التقديرية.",
    path: ["deposit"],
  });

export const repairStatusSchema = z.object({
  status: z.enum(REPAIR_STATUSES, { message: "الحالة غير صحيحة." }),
  note: optionalText(500),
});

export const repairUpdateSchema = z.object({
  customerName: optionalText(120),
  customerPhone: optionalPhone,
  faultDescription: optionalText(1500),
  serviceName: optionalText(120),
  technicianNotes: optionalText(1000),
  customerNotes: optionalText(1000),
  conditionOnReceive: optionalText(700),
  accessories: optionalText(300),
  hasCharger: z.boolean().optional(),
  hasCable: z.boolean().optional(),
  hasBox: z.boolean().optional(),
  estimatedCost: money("التكلفة التقديرية").optional(),
  finalCost: money("قيمة الصيانة").optional(),
  discount: money("الخصم").optional(),
  deposit: money("العربون").optional(),
  paid: money("المدفوع").optional(),
  expectedDeliveryAt: z
    .string()
    .trim()
    .optional()
    .refine((value) => value === undefined || value === "" || !Number.isNaN(Date.parse(value)), "التاريخ غير صحيح."),
  deviceType: optionalText(80),
  brand: optionalText(80),
  model: optionalText(80),
  serial: optionalText(80),
  imei: optionalText(40),
  color: optionalText(40),
});

export const addFaultSchema = z.object({
  text: requiredText("وصف العطل", 1500),
});

export const repairDeliverSchema = z.object({
  finalCost: money("قيمة الصيانة"),
  discount: optionalMoney("الخصم"),
  amountPaid: optionalMoney("المبلغ المدفوع"),
  paymentMethod: z.enum(PAYMENT_METHODS, { message: "طريقة الدفع غير صحيحة." }),
  notes: optionalText(700),
  confirmOverpay: z.boolean().default(false),
  print: z.boolean().default(true),
});

/* ------------------------------ المنتجات ------------------------------ */

export const productSchema = z.object({
  name: requiredText("اسم المنتج", 150),
  barcode: optionalText(60),
  category: optionalText(80),
  brand: optionalText(80),
  model: optionalText(80),
  description: optionalText(700),
  unit: z.string().trim().min(1, "وحدة القياس مطلوبة.").max(20).default("قطعة"),
  quantity: quantity("الكمية").default(0),
  minQuantity: quantity("الحد الأدنى للمخزون").default(0),
  costPrice: optionalMoney("سعر التكلفة"),
  wholesalePrice: optionalMoney("سعر الجملة"),
  salePrice: money("سعر البيع"),
  supplierId: optionalText(64),
  location: optionalText(80),
  notes: optionalText(700),
});

/** تحديث المنتج بدون الكمية والقيم الافتراضية حتى لا تُرفض الأسعار. */
export const productUpdateSchema = z.object({
  name: requiredText("اسم المنتج", 150).optional(),
  barcode: optionalText(60),
  category: optionalText(80),
  brand: optionalText(80),
  model: optionalText(80),
  description: optionalText(700),
  unit: z.string().trim().min(1, "وحدة القياس مطلوبة.").max(20).optional(),
  minQuantity: quantity("الحد الأدنى للمخزون").optional(),
  costPrice: money("سعر التكلفة").optional(),
  wholesalePrice: money("سعر الجملة").optional(),
  salePrice: money("سعر البيع").optional(),
  supplierId: optionalText(64),
  location: optionalText(80),
  notes: optionalText(700),
});

export const stockAdjustSchema = z.object({
  productId: requiredText("المنتج", 64),
  type: z.enum(STOCK_MOVEMENT_TYPES, { message: "نوع الحركة غير صحيح." }),
  quantity: z
    .number({ message: "الكمية يجب أن تكون رقمًا." })
    .int("الكمية يجب أن تكون رقمًا صحيحًا.")
    .min(0, "لا يمكن إدخال كمية سالبة.")
    .max(1_000_000, "الكمية كبيرة جدًا."),
  reason: optionalText(300),
});

/* ------------------------------ الموردون ------------------------------ */

export const supplierSchema = z.object({
  name: requiredText("اسم المورد", 120),
  phone: phoneSchema,
  phone2: optionalPhone,
  email: optionalEmail,
  address: optionalText(250),
  notes: optionalText(700),
  totalPurchases: optionalMoney("إجمالي المشتريات"),
  paid: optionalMoney("المدفوع"),
});

export const supplierUpdateSchema = supplierSchema.partial();

/* --------------------------- فواتير المشتريات --------------------------- */

export const purchaseCreateSchema = z
  .object({
    /** معرّف يولّده المتصفح مرة واحدة لكل فاتورة: إعادة الإرسال لا تكرر المخزون أو رصيد المورد. */
    requestId: z
      .string({ message: "معرّف الطلب مطلوب." })
      .trim()
      .regex(/^[A-Za-z0-9_-]{8,64}$/, "معرّف الطلب غير صحيح."),
    supplierId: requiredText("المورد", 64),
    supplierInvoiceNumber: optionalText(60),
    items: z
      .array(
        z.object({
          productId: requiredText("المنتج", 64),
          quantity: quantity("الكمية").min(1, "الكمية يجب أن تكون ١ على الأقل."),
          unitCost: money("سعر الشراء"),
        }),
      )
      .min(1, "يجب إضافة صنف واحد على الأقل.")
      .max(100, "عدد الأصناف كبير جدًا في فاتورة واحدة."),
    paid: optionalMoney("المدفوع للمورد"),
    paymentMethod: z.enum(PAYMENT_METHODS, { message: "طريقة الدفع غير صحيحة." }).default("نقدي"),
    updateCostPrice: z.boolean().default(true),
    notes: optionalText(700),
  })
  .refine((value) => new Set(value.items.map((item) => item.productId)).size === value.items.length, {
    message: "لا يمكن تكرار نفس المنتج أكثر من مرة في فاتورة المشتريات.",
    path: ["items"],
  });

export const purchaseCancelSchema = z.object({
  reason: z.string().trim().min(3, "يرجى كتابة سبب الإلغاء.").max(300),
});

/* ------------------------------ الفواتير ------------------------------ */

export const invoiceCreateSchema = z
  .object({
    customerId: z.string().trim().optional(),
    customerName: optionalText(120),
    customerPhone: optionalPhone,
    items: z
      .array(
        z.object({
          type: z.enum(["product", "service"]).default("product"),
          productId: optionalText(64),
          name: optionalText(120),
          quantity: z
            .number({ message: "الكمية يجب أن تكون رقمًا." })
            .int("الكمية يجب أن تكون رقمًا صحيحًا.")
            .min(1, "الكمية يجب أن تكون ١ على الأقل.")
            .max(100_000, "الكمية كبيرة جدًا."),
          unitPrice: money("سعر البيع"),
          discount: optionalMoney("الخصم"),
        }).superRefine((item, context) => {
          if (item.type === "product" && !item.productId) {
            context.addIssue({ code: "custom", message: "المنتج مطلوب.", path: ["productId"] });
          }
          if (item.type === "service" && !item.name) {
            context.addIssue({ code: "custom", message: "اسم الخدمة مطلوب.", path: ["name"] });
          }
        }),
      )
      .min(1, "يجب إضافة منتج واحد على الأقل إلى الفاتورة."),
    discount: optionalMoney("الخصم"),
    amountPaid: optionalMoney("المبلغ المدفوع"),
    paymentMethod: z.enum(PAYMENT_METHODS, { message: "طريقة الدفع غير صحيحة." }),
    notes: optionalText(700),
    confirmOverpay: z.boolean().default(false),
    print: z.boolean().default(true),
  })
  .refine((value) => Boolean(value.customerId) || Boolean(value.customerName), {
    message: "يجب اختيار عميل أو كتابة اسم العميل.",
    path: ["customerName"],
  });

/* ----------------------------- المدفوعات ----------------------------- */

export const paymentSchema = z.object({
  refType: z.enum(["فاتورة", "صيانة"], { message: "نوع العملية غير صحيح." }),
  refId: requiredText("رقم العملية", 64),
  amount: z.number({ message: "المبلغ يجب أن يكون رقمًا." }).positive("المبلغ يجب أن يكون أكبر من صفر."),
  method: z.enum(PAYMENT_METHODS, { message: "طريقة الدفع غير صحيحة." }),
  notes: optionalText(500),
  confirmOverpay: z.boolean().default(false),
});

/* ----------------------------- المصروفات ----------------------------- */

export const expenseSchema = z.object({
  title: requiredText("بيان المصروف", 150),
  category: requiredText("التصنيف", 80),
  amount: z.number({ message: "المبلغ يجب أن يكون رقمًا." }).positive("المبلغ يجب أن يكون أكبر من صفر."),
  notes: optionalText(500),
  at: isoDate,
});

export const expenseUpdateSchema = expenseSchema.partial();

/* ---------------------------- المستخدمون ---------------------------- */

export const userCreateSchema = z.object({
  name: requiredText("اسم المستخدم", 100),
  email: z.string().trim().email("البريد الإلكتروني غير صحيح."),
  phone: optionalPhone,
  password: z.string().min(8, "كلمة المرور يجب ألا تقل عن ٨ أحرف.").max(72, "كلمة المرور طويلة جدًا."),
  role: z.enum(["admin", "sales"], { message: "الصلاحية غير صحيحة." }),
});

export const userUpdateSchema = z.object({
  name: optionalText(100),
  phone: optionalPhone,
  role: z.enum(["admin", "sales"]).optional(),
  active: z.boolean().optional(),
});

export const userPasswordSchema = z.object({
  password: z.string().min(8, "كلمة المرور يجب ألا تقل عن ٨ أحرف.").max(72, "كلمة المرور طويلة جدًا."),
});

/* ----------------------------- الإعدادات ----------------------------- */

export const shopSettingsSchema = z.object({
  shopName: requiredText("اسم المحل", 120),
  legalName: optionalText(120),
  address: optionalText(250).transform((value) => value ?? ""),
  phone: optionalText(25).transform((value) => value ?? ""),
  phone2: optionalText(25),
  email: optionalEmail,
  website: optionalText(150),
  facebook: optionalText(150),
  instagram: optionalText(150),
  whatsapp: optionalText(60),
  currency: z.string().trim().min(1, "العملة مطلوبة.").max(10).default("ج.م"),
  whatsappReceivedMessage: z.string().trim().max(1500, "نص رسالة الاستلام طويل جدًا.").optional().or(z.literal("")),
  whatsappRepairedMessage: z.string().trim().max(1500, "نص رسالة الإصلاح طويل جدًا.").optional().or(z.literal("")),
  whatsappNotRepairedMessage: z
    .string()
    .trim()
    .max(1500, "نص رسالة عدم الإصلاح طويل جدًا.")
    .optional()
    .or(z.literal("")),
  whatsappDeliveredMessage: z.string().trim().max(1500, "نص رسالة التسليم طويل جدًا.").optional().or(z.literal("")),
});

export const invoiceSettingsSchema = z.object({
  invoicePrefix: requiredText("بادئة رقم الفاتورة", 20),
  repairPrefix: requiredText("بادئة رقم الصيانة", 20),
  invoiceStartNumber: z.number().int().min(1, "رقم البداية يجب أن يكون ١ على الأقل.").max(999999),
  repairStartNumber: z.number().int().min(1, "رقم البداية يجب أن يكون ١ على الأقل.").max(999999),
  paperWidth: z.enum(["58mm", "80mm", "A4"], { message: "حجم الورق غير صحيح." }),
  showLogo: z.boolean(),
  footerText: optionalText(300).transform((value) => value ?? ""),
  saleTerms: optionalText(500).transform((value) => value ?? ""),
  thanksMessage: optionalText(200).transform((value) => value ?? ""),
  deliveryTerms: optionalText(500).transform((value) => value ?? ""),
});

export const printingSettingsSchema = z.object({
  receiptPrinterName: optionalText(150).transform((value) => value ?? ""),
  labelPrinterName: optionalText(150).transform((value) => value ?? ""),
  receiptMode: z.enum(["escpos", "windows"]),
  labelMode: z.enum(["escpos", "windows"]),
  autoPrintOnReceive: z.boolean(),
  autoPrintLabelOnReceive: z.boolean(),
  autoPrintOnDelivery: z.boolean(),
  autoPrintOnSale: z.boolean(),
  label: z.object({
    widthMm: z.number().min(20, "عرض الملصق صغير جدًا.").max(80, "عرض الملصق كبير جدًا."),
    heightMm: z.number().min(15, "ارتفاع الملصق صغير جدًا.").max(80, "ارتفاع الملصق كبير جدًا."),
    fontSize: z.number().min(8, "حجم الخط صغير جدًا.").max(24, "حجم الخط كبير جدًا."),
    orientation: z.enum(["landscape", "portrait"]).optional().default("landscape"),
    rotate: z.coerce
      .number()
      .pipe(z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]))
      .optional()
      .default(0),
    showLogo: z.boolean(),
    showQr: z.boolean(),
    showBarcode: z.boolean(),
    showCustomer: z.boolean(),
    showDeviceType: z.boolean(),
    showBrandModel: z.boolean(),
    showSerial: z.boolean(),
    showStatus: z.boolean(),
  }),
});

/* ------------------------------ الطباعة ------------------------------ */

export const printRequestSchema = z.object({
  document: z.enum(["فاتورة", "إيصال استلام", "إيصال تسليم", "ملصق جهاز"], {
    message: "نوع المستند غير صحيح.",
  }),
  copies: z.number().int().min(1).max(5).default(1),
});

/* ------------------------------ الاستعلام ------------------------------ */

export const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  cursor: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.string().trim().max(60).optional(),
  from: z.string().trim().max(40).optional(),
  to: z.string().trim().max(40).optional(),
  archived: z.enum(["0", "1"]).default("0"),
  customerId: z.string().trim().max(64).optional(),
  supplierId: z.string().trim().max(64).optional(),
  productId: z.string().trim().max(64).optional(),
  sort: z.string().trim().max(40).optional(),
  lowStock: z.enum(["0", "1"]).optional(),
  notify: z.enum(["0", "1"]).optional(),
});

export type ListQuery = z.infer<typeof listQuerySchema>;
