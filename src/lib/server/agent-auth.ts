import "server-only";

import { timingSafeEqual } from "node:crypto";

import { AppError } from "./http";

/**
 * مصادقة برنامج الطباعة المحلي.
 * يستخدم رمزًا مخصّصًا للطباعة فقط، ولا يمنح أي صلاحيات إدارية.
 */
export function requireAgent(request: Request): void {
  const expected = process.env.PRINT_AGENT_TOKEN ?? "";
  if (!expected || expected.length < 16) {
    throw new AppError("SERVER", "لم يتم ضبط رمز برنامج الطباعة على الخادم.");
  }
  const provided = request.headers.get("x-agent-token") ?? "";
  if (provided.length !== expected.length) throw new AppError("UNAUTHENTICATED", "رمز برنامج الطباعة غير صحيح.");
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (!timingSafeEqual(a, b)) throw new AppError("UNAUTHENTICATED", "رمز برنامج الطباعة غير صحيح.");
}
