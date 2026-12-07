import { createFileRoute } from "@tanstack/react-router";
import { AuthCard } from "@/components/auth/AuthCard";

export const Route = createFileRoute("/login")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { deleted?: true } =>
    search["deleted"] === "1" || search["deleted"] === true ? { deleted: true } : {},
  head: () => ({
    meta: [
      { title: "Login de administração — StudyMind AI" },
      { name: "description", content: "Acesso restrito às contas autorizadas." },
      { property: "og:title", content: "Entrar — StudyMind AI" },
      { property: "og:description", content: "Acesse sua conta StudyMind." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Login,
});

function Login() {
  const { deleted } = Route.useSearch();
  return (
    <AuthCard
      mode="login"
      restricted
      notice={deleted ? "Sua conta foi apagada. Você pode criar uma nova conta quando quiser." : ""}
    />
  );
}
