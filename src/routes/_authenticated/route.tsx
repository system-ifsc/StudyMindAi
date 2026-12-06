import { isAuthConfigured } from "@/lib/auth-config";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { auth } from "@/lib/auth/client";

import { adminRequest } from "@/lib/repo/admin-client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (!isAuthConfigured()) throw redirect({ to: "/login" });
    const { data, error } = await auth.getUser();
    // A failed validation is not a signed-out session: redirecting would loop
    // when /login still sees the persisted session.
    if (error) throw error;
    if (!data.user) throw redirect({ to: "/login" });
    const access = await adminRequest<{ admin: boolean; adminOnly?: boolean }>({
      action: "status",
    }).catch(() => ({ admin: false, adminOnly: false }));
    if (access.adminOnly && location.pathname !== "/app/admin")
      throw redirect({ to: "/app/$section", params: { section: "admin" } });
    return { user: data.user };
  },
  component: () => <Outlet />,
});
