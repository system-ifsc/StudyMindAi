import type { Connect, Plugin } from "vite";
import { isConnectionReset, connectionInterruptedMessage } from "../connection-error.ts";

/** Handle the assistant's transport failures before Vite's development error overlay. */
export const assistantTransportError: Connect.ErrorHandleFunction = (error, req, res, next) => {
  const path = req.url?.split("?", 1)[0];
  if (path !== "/api/assistant" || !isConnectionReset(error)) return next(error);
  // A reset during streaming cannot receive another HTTP response.
  if (req.aborted || res.destroyed || res.writableEnded) return;
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.statusCode = 503;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Authorization");
  res.end(JSON.stringify({ error: connectionInterruptedMessage }));
};
export function assistantTransportPlugin(): Plugin {
  return {
    name: "studymind:assistant-transport",
    apply: "serve",
    enforce: "post",
    configureServer(server) {
      // Registered after Nitro's response middleware, before Vite's error handler.
      return () => {
        server.middlewares.use(assistantTransportError);
      };
    },
  };
}
