import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/local")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { getRequestIP } = await import("@tanstack/react-start/server");
        const peer = getRequestIP({ xForwardedFor: false });
        return (await import("@/lib/local/api.server")).handleLocalApi(request, peer);
      },
    },
  },
});
