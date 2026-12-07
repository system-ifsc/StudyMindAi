import { shouldReloadPageModule } from "@/lib/core/page-recovery";
import { StartupScreen } from "@/components/brand/StartupScreen";
import { Brain } from "lucide-react";
import { finishPasswordRecovery } from "@/lib/auth/recovery";
import { redirectPasswordRecovery } from "@/lib/auth/recovery-routing";
import { useMonitoring, reportClientError } from "@/hooks/use-monitoring";
import { isAuthConfigured } from "@/lib/auth-config";
import { InteractionFeedback } from "@/components/feedback/InteractionFeedback";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  useRouter,
  useRouterState,
  Link,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import motionCss from "../motion.css?url";
import { Toaster } from "@/components/ui/sonner";
import { auth } from "@/lib/auth/client";
import { preferencesInitScript } from "@/hooks/use-preferences";
import { themeInitScript } from "@/hooks/use-theme";

const maintenanceMode = true;

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          A página que você procura não existe ou foi movida.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error }: ErrorComponentProps) {
  useEffect(() => {
    void reportClientError();
    // Reload once to get the new asset manifest; failed imports stay cached by the browser.
    try {
      const key = `studymind:module-reload:${window.location.pathname}`;
      const previous = sessionStorage.getItem(key);
      const now = Date.now();
      if (shouldReloadPageModule(error, previous === null ? NaN : Number(previous), now)) {
        sessionStorage.setItem(key, String(now));
        window.location.reload();
      }
    } catch {
      // Storage may be unavailable; leave the manual retry available without a reload loop.
    }
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Esta página não carregou
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Algo deu errado. Tente novamente ou volte ao início.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              window.location.reload();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tentar novamente
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Voltar ao início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: ({ location }) => redirectPasswordRecovery(location.pathname),
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "StudyMind AI — Estudo com estratégia" },
      {
        name: "description",
        content: "Organize disciplinas, atividades, foco e revisões em um só lugar.",
      },
      { property: "og:title", content: "StudyMind AI" },
      {
        property: "og:description",
        content: "Organize disciplinas, atividades, foco e revisões em um só lugar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "stylesheet", href: motionCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Manrope:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript + preferencesInitScript }} />
      </head>
      <body>
        {maintenanceMode && pathname === "/" ? (
          <main className="maintenance-screen flex min-h-dvh items-center justify-center bg-background px-6 py-12 text-foreground">
            <div className="maintenance-glow maintenance-glow-one" aria-hidden="true" />
            <div className="maintenance-glow maintenance-glow-two" aria-hidden="true" />
            <div className="maintenance-stars" aria-hidden="true" />
            <div className="maintenance-asteroids" aria-hidden="true">
              {Array.from({ length: 7 }, (_, index) => (
                <div
                  key={index}
                  className={`maintenance-asteroid maintenance-asteroid-${index + 1}`}
                >
                  <span />
                </div>
              ))}
            </div>
            <section
              aria-labelledby="maintenance-title"
              className="maintenance-card w-full max-w-xl rounded-2xl border border-primary/20 bg-card p-8 text-center shadow-sm sm:p-12"
            >
              <div className="mb-8 flex justify-center">
                <Link
                  to="/login"
                  aria-label="StudyMind AI — entrar ou trocar de conta"
                  className="maintenance-core bg-brand text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                >
                  <Brain aria-hidden="true" />
                </Link>
              </div>
              <p className="maintenance-brand-name mb-6 font-display text-lg font-semibold leading-none">
                StudyMind <span className="text-primary">AI</span>
              </p>
              <h1 id="maintenance-title" className="text-base leading-relaxed">
                <span className="font-semibold">Servidor temporariamente parado.</span>{" "}
                <span className="font-normal text-muted-foreground">
                  Voltaremos em janeiro com novas funcionalidades e recursos.
                </span>
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                Agradecemos pela paciência e esperamos você na reabertura!
              </p>
            </section>
          </main>
        ) : (
          <StartupScreen>{children}</StartupScreen>
        )}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  useMonitoring();
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  useEffect(() => {
    if (!isAuthConfigured()) return;
    const { data } = auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") finishPasswordRecovery();
      if (event === "PASSWORD_RECOVERY") {
        // Defer navigation until the auth callback releases its lock.
        setTimeout(() => {
          void router.navigate({ to: "/reset-password", replace: true });
        }, 0);
        return;
      }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      // Auth emits while holding its session lock. Route guards read that same
      // session: start them only after the callback has returned.
      setTimeout(() => {
        void router.invalidate();
        if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
        else queryClient.removeQueries({ queryKey: ["real"] });
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    let registration: ServiceWorkerRegistration | undefined;
    const update = () => {
      if (document.visibilityState === "visible") void registration?.update().catch(() => {});
    };
    void navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((value) => {
        registration = value;
        update();
      })
      .catch(() => {
        // A instalação offline opcional não deve impedir o uso normal do app.
      });
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <InteractionFeedback />
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  );
}
