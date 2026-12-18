import type { Customer, Device, Invoice, Payment, Repair } from "@/lib/types";
import { requirePermission, requireUser } from "@/lib/server/auth";
import { col, docToPlain } from "@/lib/server/collections";
import { AppError, handleRouteError, ok } from "@/lib/server/http";
import { sanitizeInvoices } from "@/lib/server/sanitize";
import { applyKnownCustomerFields } from "@/lib/server/sync-customer";
import { getCustomerBalances } from "@/lib/server/customer-balance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** ملف العميل الكامل: بياناته وأجهزته وصياناته وفواتيره ومدفوعاته. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission(request, "customers.view");
    const user = await requireUser(request);
    const { id } = await params;

    const customerSnapshot = await col.customers().doc(id).get();
    if (!customerSnapshot.exists) throw new AppError("NOT_FOUND", "العميل غير موجود.");

    const customer = docToPlain<Customer>(customerSnapshot);
    const known = { id: customer.id, name: customer.name, phone: customer.phone };

    const [devices, repairs, invoices, payments, balances] = await Promise.all([
      col.devices().where("customerId", "==", id).orderBy("createdAt", "desc").limit(30).get(),
      col.repairs().where("customerId", "==", id).orderBy("receivedAt", "desc").limit(30).get(),
      col.invoices().where("customerId", "==", id).orderBy("createdAt", "desc").limit(30).get(),
      col.payments().where("customerId", "==", id).orderBy("at", "desc").limit(30).get(),
      getCustomerBalances([id]),
    ]);

    // نفس العميل معروف مسبقًا — بدون getAll لكل بند (كان N+1).
    return ok({
      customer,
      openBalance: balances.get(id) ?? 0,
      devices: applyKnownCustomerFields(
        devices.docs.map((doc) => docToPlain<Device>(doc)),
        known,
      ),
      repairs: applyKnownCustomerFields(
        repairs.docs.map((doc) => docToPlain<Repair>(doc)),
        known,
      ),
      invoices: sanitizeInvoices(
        applyKnownCustomerFields(
          invoices.docs.map((doc) => docToPlain<Invoice>(doc)),
          known,
        ),
        user,
      ),
      payments: applyKnownCustomerFields(
        payments.docs.map((doc) => docToPlain<Payment>(doc)),
        known,
      ),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
