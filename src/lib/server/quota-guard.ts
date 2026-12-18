import "server-only";

import { QUOTA_USER_MESSAGE } from "@/lib/messages";
import { isQuotaError } from "@/lib/quota";

const CIRCUIT_MS = 20 * 60 * 1000;
let circuitOpenUntil = 0;

export { QUOTA_USER_MESSAGE };

export function noteQuotaError(): void {
  circuitOpenUntil = Date.now() + CIRCUIT_MS;
}

export function isQuotaCircuitOpen(): boolean {
  return Date.now() < circuitOpenUntil;
}

export function tripIfQuota(error: unknown): boolean {
  if (!isQuotaError(error)) return false;
  noteQuotaError();
  return true;
}
