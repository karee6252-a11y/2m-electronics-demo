"use client";

import { SWRConfig } from "swr";

import { swrFetcher } from "@/lib/api-client";

import { AuthProvider } from "./auth-provider";
import { LockZoom } from "./lock-zoom";
import { NetworkProvider } from "./network-provider";
import { ServiceWorkerRegistrar } from "./service-worker-registrar";
import { ToastProvider } from "./toast-provider";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <SWRConfig
      value={{
        fetcher: swrFetcher,
        revalidateOnFocus: false,
        revalidateOnReconnect: true,
        shouldRetryOnError: false,
        refreshInterval: 0,
        dedupingInterval: 8000,
      }}
    >
      <ToastProvider>
        <NetworkProvider>
          <AuthProvider>
            <ServiceWorkerRegistrar />
            <LockZoom />
            {children}
          </AuthProvider>
        </NetworkProvider>
      </ToastProvider>
    </SWRConfig>
  );
}
