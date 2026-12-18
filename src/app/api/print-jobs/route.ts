import type { PrintJob } from "@/lib/types";
import { listQuerySchema } from "@/lib/validation";
import { requirePermission } from "@/lib/server/auth";
import { col } from "@/lib/server/collections";
import { handleRouteError, ok, parseQuery } from "@/lib/server/http";
import { paginate } from "@/lib/server/query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePermission(request, "printing.queue.view");
    const query = parseQuery(request, listQuerySchema);

    let base: FirebaseFirestore.Query = col.printJobs();
    if (query.status) base = base.where("status", "==", query.status);
    base = base.orderBy("createdAt", "desc");

    const result = await paginate<PrintJob>(base, {
      limit: query.limit,
      cursor: query.cursor,
      collection: col.printJobs(),
    });

    // محتوى المستند غير مطلوب في القائمة، يُحذف لتقليل حجم الاستجابة
    return ok({
      ...result,
      items: result.items.map(({ document: _document, ...job }) => job),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
