import "server-only";

import type { Invoice, Product, SessionUser } from "@/lib/types";

/**
 * حجب البيانات المالية السرّية.
 * تُطبَّق على كل استجابة قبل مغادرة الخادم، بحيث لا تصل أسعار التكلفة
 * أو الجملة أو الأرباح إلى جهاز موظف المبيعات من الأساس.
 */

export function canSeeCost(user: SessionUser): boolean {
  return user.role === "admin";
}

export function sanitizeProduct(product: Product, user: SessionUser): Product {
  if (canSeeCost(user)) return product;
  const { costPrice: _cost, wholesalePrice: _wholesale, ...safe } = product;
  return safe as Product;
}

export function sanitizeProducts(products: Product[], user: SessionUser): Product[] {
  if (canSeeCost(user)) return products;
  return products.map((product) => sanitizeProduct(product, user));
}

export function sanitizeInvoice(invoice: Invoice, user: SessionUser): Invoice {
  if (canSeeCost(user)) return invoice;
  const { totalCost: _totalCost, profit: _profit, ...safe } = invoice;
  return {
    ...safe,
    items: (invoice.items ?? []).map((item) => {
      const { unitCost: _unitCost, ...safeItem } = item;
      return safeItem;
    }),
  } as Invoice;
}

export function sanitizeInvoices(invoices: Invoice[], user: SessionUser): Invoice[] {
  if (canSeeCost(user)) return invoices;
  return invoices.map((invoice) => sanitizeInvoice(invoice, user));
}

/** إزالة المفاتيح غير المعرّفة قبل الكتابة في قاعدة البيانات. */
export function pruneUndefined<T extends Record<string, unknown>>(input: T): T {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) output[key] = value;
  }
  return output as T;
}
