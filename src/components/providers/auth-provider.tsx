"use client";

/**
 * DEMO BUILD: there is no real sign-in. The visitor is signed in as the demo
 * admin automatically; the login page only needs a click.
 */

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { api, errorMessage } from "@/lib/api-client";
import { can, type Permission } from "@/lib/permissions";
import type { SessionUser } from "@/lib/types";

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  configured: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  hasPermission: (permission: Permission) => boolean;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const KEY = "demo-signed-out";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const profile = await api.get<SessionUser>("/api/auth/me");
      setUser(profile);
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
      throw caught;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionStorage.getItem(KEY) === "1") {
      setLoading(false);
      return;
    }
    void load().catch(() => undefined);
  }, [load]);

  const signIn = useCallback(async () => {
    sessionStorage.removeItem(KEY);
    await load();
  }, [load]);

  const signOutUser = useCallback(async () => {
    sessionStorage.setItem(KEY, "1");
    setUser(null);
    router.replace("/login");
  }, [router]);

  const resetPassword = useCallback(async () => undefined, []);
  const hasPermission = useCallback((permission: Permission) => can(user?.role, permission), [user?.role]);

  useEffect(() => {
    if (loading) return;
    const isLoginPage = pathname === "/login";
    if (!user && !isLoginPage) router.replace("/login");
    if (user && isLoginPage) router.replace("/");
  }, [loading, pathname, router, user]);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, configured: true, error, signIn, signOutUser, resetPassword, hasPermission, refreshProfile: load }),
    [error, hasPermission, load, loading, resetPassword, signIn, signOutUser, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
