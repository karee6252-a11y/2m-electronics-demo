import { z } from "zod";

import { requireUser } from "@/lib/server/auth";
import { handleRouteError, ok, parseQuery } from "@/lib/server/http";
import { buildReport } from "@/lib/server/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  type: z.enum(["sales", "profit", "inventory", "repairs", "staff", "customers"], {
    message: "نوع التقرير غير صحيح.",
  }),
  from: z.string().trim().max(20).optional(),
  to: z.string().trim().max(20).optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const query = parseQuery(request, schema);
    const report = await buildReport(user, query.type, query.from, query.to);
    return ok(report);
  } catch (error) {
    return handleRouteError(error);
  }
}
