import { z } from "zod";

import { PURGE_CONFIRM_WORD, PURGE_KINDS } from "@/lib/purge";
import { requirePermission } from "@/lib/server/auth";
import { clientIp, handleRouteError, ok, parseBody, parseQuery } from "@/lib/server/http";
import { previewPurge, runPurge } from "@/lib/server/purge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const previewSchema = z.object({
  kind: z.enum(PURGE_KINDS, { message: "نوع العنصر غير صحيح." }),
  id: z.string().trim().min(1, "المعرّف مطلوب.").max(80),
});

const deleteSchema = previewSchema.extend({
  confirm: z
    .string({ message: "يرجى كتابة كلمة التأكيد." })
    .trim()
    .refine((value) => value === PURGE_CONFIRM_WORD, `للتأكيد اكتب كلمة ${PURGE_CONFIRM_WORD}.`),
});

export async function GET(request: Request) {
  try {
    await requirePermission(request, "records.delete");
    const { kind, id } = parseQuery(request, previewSchema);
    return ok(await previewPurge(kind, id));
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requirePermission(request, "records.delete");
    const input = await parseBody(request, deleteSchema);
    const result = await runPurge(input.kind, input.id, user, clientIp(request));
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
