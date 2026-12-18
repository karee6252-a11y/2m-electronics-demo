"use client";

import { WifiOff } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";

const NetworkContext = createContext<boolean>(true);

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return (
    <NetworkContext.Provider value={online}>
      {!online ? (
        <div className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] text-sm font-semibold text-white no-print">
          <WifiOff className="size-4" aria-hidden />
          <span>لا يوجد اتصال بالإنترنت. يرجى الاتصال بالإنترنت لإتمام هذه العملية.</span>
        </div>
      ) : null}
      {children}
    </NetworkContext.Provider>
  );
}

export function useOnline(): boolean {
  return useContext(NetworkContext);
}
