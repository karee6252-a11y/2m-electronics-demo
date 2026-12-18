"use client";

import { ERROR_MESSAGES, QUOTA_USER_MESSAGE } from "@/lib/messages";
import { classifyFailure } from "@/lib/quota";

export interface ApiErrorShape {
  code: string;
  message: string;
  details?: Record<string, string>;
}

export class ApiError extends Error {
  readonly code: string;
  readonly details?: Record<string, string>;
  readonly status: number;

  constructor(error: ApiErrorShape, status: number) {
    super(error.message || ERROR_MESSAGES.SERVER);
    this.code = error.code;
    this.details = error.details;
    this.status = status;
  }
}

/** رمز الدخول الحالي، يُستخدم أيضًا عند رفع الملفات خارج غلاف الطلبات. */
export async function getFirebaseIdToken(): Promise<string | null> {
  return "demo"; // DEMO BUILD: no real sign-in
}

async function authHeader(): Promise<Record<string, string>> {
  const token = await getFirebaseIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new ApiError({ code: "OFFLINE", message: ERROR_MESSAGES.OFFLINE }, 503);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeader()),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError({ code: "OFFLINE", message: "تعذّر الاتصال بالخادم، تأكد من اتصالك بالإنترنت." }, 503);
  }

  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  const envelope = payload as { ok?: boolean; data?: T; error?: ApiErrorShape } | null;

  if (!response.ok || !envelope?.ok) {
    const raw = envelope?.error ?? { code: "SERVER", message: ERROR_MESSAGES.SERVER };
    const classified = classifyFailure({ ...raw, status: response.status });
    throw new ApiError(
      {
        code: classified.kind === "quota" ? "QUOTA" : raw.code,
        message: classified.kind === "quota" ? QUOTA_USER_MESSAGE : (raw.message || classified.message),
        details: raw.details,
      },
      response.status,
    );
  }

  return envelope.data as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
  del: <T>(path: string, body?: unknown) => request<T>(path, { method: "DELETE", body }),
};

/** دالة الجلب المستخدمة مع SWR */
export const swrFetcher = <T>(path: string) => api.get<T>(path);

export function errorMessage(error: unknown): string {
  const classified = classifyFailure(error);
  if (classified.kind === "quota") return QUOTA_USER_MESSAGE;
  if (error instanceof ApiError) return error.message || classified.message;
  if (error instanceof Error && error.message) return classified.message || error.message;
  return classified.message || ERROR_MESSAGES.SERVER;
}

/** يبني رابط استعلام مع تجاهل القيم الفارغة. */
export function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}
