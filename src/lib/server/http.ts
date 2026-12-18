import "server-only";

import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";

import { ERROR_MESSAGES, QUOTA_USER_MESSAGE, type ResponseCode } from "@/lib/messages";
import { isQuotaError } from "@/lib/quota";
import { tripIfQuota } from "@/lib/server/quota-guard";

/** خطأ يحمل رسالة عربية جاهزة للعرض للمستخدم النهائي. */
export class AppError extends Error {
  readonly code: ResponseCode;
  readonly status: number;
  readonly details?: Record<string, string>;

  constructor(code: ResponseCode, message?: string, details?: Record<string, string>) {
    super(message ?? ERROR_MESSAGES[code]);
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = details;
  }
}

const STATUS_BY_CODE: Record<ResponseCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 422,
  CONFLICT: 409,
  INACTIVE: 403,
  RATE_LIMIT: 429,
  OFFLINE: 503,
  QUOTA: 503,
  SERVER: 500,
};

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, { status: 200, ...init });
}

export function created<T>(data: T) {
  return NextResponse.json({ ok: true, data }, { status: 201 });
}

export function failure(code: ResponseCode, message?: string, details?: Record<string, string>) {
  return NextResponse.json(
    { ok: false, error: { code, message: message ?? ERROR_MESSAGES[code], details } },
    { status: STATUS_BY_CODE[code] },
  );
}

/** يحوّل أخطاء التحقق إلى رسائل عربية مرتبطة بكل حقل. */
function zodToDetails(error: ZodError): Record<string, string> {
  const details: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.join(".") || "عام";
    if (!details[path]) details[path] = issue.message;
  }
  return details;
}

export function handleRouteError(error: unknown) {
  if (error instanceof AppError) {
    return failure(error.code, error.message, error.details);
  }
  if (error instanceof ZodError) {
    return failure("VALIDATION", ERROR_MESSAGES.VALIDATION, zodToDetails(error));
  }
  const message = error instanceof Error ? error.message : String(error);
  console.error("[خطأ في الخادم]", message);
  if (tripIfQuota(error) || isQuotaError(error)) {
    return failure("QUOTA", QUOTA_USER_MESSAGE);
  }
  return failure("SERVER");
}

export async function parseBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError("VALIDATION", "تعذّرت قراءة البيانات المرسلة.");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new AppError("VALIDATION", ERROR_MESSAGES.VALIDATION, zodToDetails(result.error));
  }
  return result.data;
}

export function parseQuery<T>(request: Request, schema: ZodType<T>): T {
  const url = new URL(request.url);
  const raw: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    raw[key] = value;
  });
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new AppError("VALIDATION", ERROR_MESSAGES.VALIDATION, zodToDetails(result.error));
  }
  return result.data;
}

export function clientIp(request: Request): string | undefined {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim();
  return request.headers.get("x-real-ip") ?? undefined;
}
