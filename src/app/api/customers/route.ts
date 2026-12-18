import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Customer } from "@/lib/types";
import { customerSchema, listQuerySchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { nextSimpleCode } from "@/lib/server/counters";
import { AppError, clientIp, created, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { notify } from "@/lib/server/notifications";
import { paginate } from "@/lib/server/query";
import { pruneUndefined } from "@/lib/server/sanitize";
import { buildSearchTerms, normalizePhone, searchKey } from "@/lib/server/search-index";
import { getCustomerBalances } from "@/lib/server/customer-balance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "customers.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.customers().where("archived", "==", query.archived === "1");

    if (query.q && query.q.length >= 2) {
      // الفهرس المركّب: archived + searchTerms + createdAt
      base = base.where("searchTerms", "array-contains", searchKey(query.q)).orderBy("createdAt", "desc");
    } else {
      base = base.orderBy("createdAt", "desc");
    }

    const result = await paginate<Customer>(base, {
      limit: query.limit,
      cursor: query.cursor,
      collection: col.customers(),
    });

    const balances = await getCustomerBalances(result.items.map((customer) => customer.id));

    return ok({
      ...result,
      items: result.items.map((customer) => ({ ...customer, totalDue: balances.get(customer.id) ?? 0 })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "customers.create");
    const input = await parseBody(request, customerSchema);

    // منع تكرار العميل بنفس رقم الهاتف
    const phoneKey = normalizePhone(input.phone);
    const duplicate = await col
      .customers()
      .where("phoneKey", "==", phoneKey)
      .where("archived", "==", false)
      .limit(1)
      .get();
    if (!duplicate.empty) {
      throw new AppError("CONFLICT", "يوجد عميل مسجّل بنفس رقم الهاتف بالفعل.");
    }

    const code = await nextSimpleCode("customer", "ع-");
    const now = FieldValue.serverTimestamp();

    const payload = pruneUndefined({
      code,
      name: input.name,
      phone: input.phone,
      phoneKey,
      phone2: input.phone2,
      email: input.email,
      address: input.address,
      notes: input.notes,
      devicesCount: 0,
      invoicesCount: 0,
      repairsCount: 0,
      totalSales: 0,
      totalDue: 0,
      archived: false,
      createdAt: now,
      updatedAt: now,
      lastActivityAt: now,
      createdByUid: user.uid,
      createdByName: user.name,
      searchTerms: buildSearchTerms([input.name, input.phone, input.phone2, code, input.email]),
    });

    const ref = await col.customers().add(payload);
    const snapshot = await ref.get();

    await writeAudit({
      user,
      action: "إضافة عميل",
      entityType: "عميل",
      entityId: ref.id,
      entityLabel: input.name,
      after: { name: input.name, phone: input.phone },
      ip: clientIp(request),
    });

    if (user.role !== "admin") {
      await notify({
        kind: "عميل",
        title: "تم إنشاء عميل جديد",
        body: `قام ${user.name} بإضافة العميل ${input.name}.`,
        link: `/customers/${ref.id}`,
        targetRole: "admin",
        actorUid: user.uid,
        actorName: user.name,
      });
    }

    return created(docToPlain<Customer>(snapshot));
  } catch (error) {
    return handleRouteError(error);
  }
}
