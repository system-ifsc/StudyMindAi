import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/admin")({
  server: {
    handlers: {
      POST: async ({ request }) => (await import("@/lib/admin.server")).handleAdmin(request),
    },
  },
});
