import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { useProfile, useRepo } from "@/hooks/use-data";
import { COMMERCIAL_CONFIG } from "@/lib/core/commercial";
import { Button } from "@/components/ui/button";

export function CreditBalance({ compact = false }: { compact?: boolean }) {
  const repo = useRepo(),
    profile = useProfile();
  const query = useQuery({
    queryKey: ["credit-balance", profile.data?.id],
    enabled: repo.mode === "real" && Boolean(profile.data?.id) && Boolean(repo.getCredits),
    queryFn: () => repo.getCredits!(),
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  if (repo.mode === "demo")
    return compact ? null : (
      <p className="text-sm text-muted-foreground">
        Demonstração: nenhum crédito real é consumido.
      </p>
    );
  if (compact) {
    const label = query.data
      ? `${query.data.remaining.toLocaleString("pt-BR")} créditos disponíveis`
      : query.isError
        ? "Saldo indisponível"
        : "Consultando saldo";
    return (
      <span
        className="credit-badge inline-flex max-w-16 shrink-0 items-center gap-1 rounded-full border bg-card px-2 py-1.5 text-xs font-semibold sm:max-w-none sm:gap-1.5 sm:px-2.5"
        aria-label={label}
        title={`${label}. Cada função de IA custa 1 crédito.`}
      >
        <Coins className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 truncate sm:hidden" aria-hidden="true">
          {query.data
            ? new Intl.NumberFormat("pt-BR", {
                notation: "compact",
                maximumFractionDigits: 1,
              }).format(query.data.remaining)
            : query.isError
              ? "—"
              : "…"}
        </span>
        <span className="hidden whitespace-nowrap sm:inline" aria-hidden="true">
          {query.data
            ? `${query.data.remaining.toLocaleString("pt-BR")} créditos`
            : query.isError
              ? "Saldo indisponível"
              : "…"}
        </span>
      </span>
    );
  }
  const balance = query.data;
  return (
    <div className="space-y-4">
      <h3 className="font-semibold">Plano e créditos de IA</h3>
      {balance ? (
        <>
          <p className="text-sm">
            Plano <strong>{COMMERCIAL_CONFIG.individual[balance.plan].name}</strong>
          </p>
          <p>
            <strong className="text-3xl text-primary">{balance.remaining}</strong> de{" "}
            {balance.allowance} créditos disponíveis
          </p>
          <progress
            className="h-2 w-full accent-primary"
            max={balance.allowance}
            value={balance.remaining}
            aria-label="Créditos disponíveis"
          />
          <p className="text-sm text-muted-foreground">
            {balance.used} utilizados. Renova em{" "}
            {new Date(balance.renewsAt).toLocaleDateString("pt-BR", { timeZone: "UTC" })} (UTC). Os
            créditos mensais não acumulam.
          </p>
        </>
      ) : (
        <p role="status">
          {query.isError ? "Saldo temporariamente indisponível." : "Consultando seu saldo…"}
        </p>
      )}
      {(balance?.bonusRemaining ?? 0) > 0 && (
        <p className="text-sm">
          Inclui <strong>{balance?.bonusRemaining?.toLocaleString("pt-BR")} créditos extras</strong>{" "}
          concedidos pelo administrador, sem expiração.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Cada mensagem, geração, correção, pesquisa com IA, transcrição ou narração consome 1
        crédito. Divisões e chamadas internas da mesma operação não cobram extras. Tokens do
        provedor não mudam esse valor. Ferramentas manuais e conteúdos salvos não consomem créditos.
      </p>
      <p className="text-xs text-muted-foreground">
        Uma operação enviada ao provedor consome 1 crédito mesmo se houver falha ou cancelamento.
        Gerar o roteiro e narrar um podcast são duas funções distintas. Limites adicionais do
        servidor podem restringir o uso diário.
      </p>
      <Button variant="outline" asChild>
        <Link to="/planos">Ver planos</Link>
      </Button>
    </div>
  );
}
