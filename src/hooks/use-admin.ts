import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminRequest, AdminHttpError } from "@/lib/repo/admin-client";
export function useAdminAccess(real: boolean, userId?: string) {
  return useQuery({
    queryKey: ["admin-access", userId],
    queryFn: () => adminRequest<{ admin: boolean; adminOnly?: boolean }>({ action: "status" }),
    enabled: real && Boolean(userId),
    staleTime: 0,
    retry: false,
    refetchInterval: 60000,
  });
}
export function useAccountPresence(real: boolean) {
  useEffect(() => {
    if (!real) return;
    let stopped = false,
      pending = false;
    async function heartbeat() {
      if (stopped || pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        await adminRequest({ action: "presence" });
      } catch (error) {
        if (!stopped && error instanceof AdminHttpError && error.status === 401)
          window.location.replace("/login");
      } finally {
        pending = false;
      }
    }
    void heartbeat();
    const timer = setInterval(() => void heartbeat(), 30000);
    document.addEventListener("visibilitychange", heartbeat);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", heartbeat);
    };
  }, [real]);
}
