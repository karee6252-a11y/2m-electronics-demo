import "server-only";

/**
 * DEMO BUILD: no Firebase project is used. db() returns an in-memory
 * database seeded with fictional data; auth and messaging are stubs.
 */
import { fakeDb } from "@/lib/demo/fake-firestore";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function db(): any {
  return fakeDb;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function adminAuth(): any {
  return {
    verifyIdToken: async () => ({ uid: "demo-admin", name: "مدير النظام (ديمو)", email: "demo@2m-demo.local", role: "admin" }),
    createUser: async (input: { email: string; displayName?: string }) => ({ uid: `u-${Date.now().toString(36)}`, email: input.email }),
    updateUser: async () => ({}),
    deleteUser: async () => undefined,
    setCustomUserClaims: async () => undefined,
    revokeRefreshTokens: async () => undefined,
    getUserByEmail: async () => { const e = new Error("not found") as Error & { code: string }; e.code = "auth/user-not-found"; throw e; },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function adminMessaging(): any {
  return { send: async () => "demo", sendEachForMulticast: async (m: { tokens: string[] }) => ({ successCount: 0, failureCount: 0, responses: m.tokens.map(() => ({ success: true })) }) };
}

export function getAdminApp() { return null; }
export function tryGetApp() { return null; }

export { isQuotaError } from "@/lib/quota";
