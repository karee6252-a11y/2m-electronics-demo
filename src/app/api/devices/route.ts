import { FieldValue } from "@/lib/demo/fake-firestore";

import type { Device } from "@/lib/types";
import { deviceSchema, listQuerySchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { writeAudit } from "@/lib/server/audit";
import { col, docToPlain } from "@/lib/server/collections";
import { nextSimpleCode } from "@/lib/server/counters";
import { AppError, clientIp, created, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { paginate } from "@/lib/server/query";
import { pruneUndefined } from "@/lib/server/sanitize";
import { buildSearchTerms, searchKey } from "@/lib/server/search-index";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "devices.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.devices();
    const searching = Boolean(query.q && query.q.length >= 2);
    // البحث والفلاتر الأخرى مع بعض محتاجين فهارس مركّبة ناقصة — نفضّل البحث ثم التصفية في الذاكرة.
    if (searching) {
      base = base.where("searchTerms", "array-contains", searchKey(query.q!));
    } else if (query.customerId) {
      base = base.where("customerId", "==", query.customerId);
    }
    base = base.orderBy("createdAt", "desc");

    const result = await paginate<Device>(base, {
      limit: searching ? Math.max(query.limit, 40) : query.limit,
      cursor: searching ? undefined : query.cursor,
      collection: col.devices(),
    });
    const archived = query.archived === "1";
    let items = result.items.filter((item) => Boolean(item.archived) === archived);
    if (searching && query.customerId) {
      items = items.filter((item) => item.customerId === query.customerId);
    }
    return ok({
      items: items.slice(0, query.limit),
      nextCursor: searching ? null : result.nextCursor,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "devices.create");
    const input = await parseBody(request, deviceSchema);

    const customerSnapshot = await col.customers().doc(input.customerId).get();
    if (!customerSnapshot.exists) throw new AppError("NOT_FOUND", "العميل المرتبط بالجهاز غير موجود.");

    const customerName = String(customerSnapshot.get("name") ?? "");
    const customerPhone = String(customerSnapshot.get("phone") ?? "");
    const code = await nextSimpleCode("device", "ج-");
    const now = FieldValue.serverTimestamp();

    const payload = pruneUndefined({
      code,
      customerId: input.customerId,
      customerName,
      customerPhone,
      deviceType: input.deviceType,
      category: input.category,
      brand: input.brand,
      model: input.model,
      serial: input.serial,
      imei: input.imei,
      color: input.color,
      bodyCondition: input.bodyCondition,
      screenCondition: input.screenCondition,
      batteryCondition: input.batteryCondition,
      hasCharger: input.hasCharger,
      hasCable: input.hasCable,
      hasBox: input.hasBox,
      accessories: input.accessories,
      description: input.description,
      notes: input.notes,
      archived: false,
      createdAt: now,
      updatedAt: now,
      createdByUid: user.uid,
      createdByName: user.name,
      searchTerms: buildSearchTerms([
        code,
        input.deviceType,
        input.brand,
        input.model,
        input.serial,
        input.imei,
        customerName,
        customerPhone,
      ]),
    });

    const ref = await col.devices().add(payload);
    await col.customers().doc(input.customerId).set(
      { devicesCount: FieldValue.increment(1), lastActivityAt: now },
      { merge: true },
    );

    await writeAudit({
      user,
      action: "إضافة جهاز",
      entityType: "جهاز",
      entityId: ref.id,
      entityLabel: `${code} - ${input.deviceType}`,
      after: { deviceType: input.deviceType, brand: input.brand, model: input.model },
      ip: clientIp(request),
    });

    const snapshot = await ref.get();
    return created(docToPlain<Device>(snapshot));
  } catch (error) {
    return handleRouteError(error);
  }
}
