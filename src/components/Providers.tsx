"use client";

import { SessionProvider } from "next-auth/react";
import { YearProvider } from "@/context/YearContext";
import { useEffect } from "react";

export function Providers({ children }: { children: React.ReactNode }) {
  // service worker for notifications (public/sw.js); harmless where push is not supported
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return (
    <SessionProvider refetchOnWindowFocus={false}>
      <YearProvider>
        {children}
      </YearProvider>
    </SessionProvider>
  );
}
