import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRight, Building2, Check, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  COMMERCIAL_CONFIG,
  formatBRL,
  individualPrice,
  institutionalQuote,
  type IndividualPlan,
} from "@/lib/core/commercial";

export const Route = createFileRoute("/planos")({
  head: () => ({
    meta: [
      { title: "Planos — StudyMind AI" },
      { name: "description", content: "Planos individuais e institucionais do StudyMind AI." },
    ],
  }),
  component: Plans,
});

function Plans() {
  const [period, setPeriod] = useState<"monthly" | "annual_installments" | "annual_upfront">(
    "monthly",
  );
  const [licenses, setLicenses] = useState(30);
  const [institutionalPlan, setInstitutionalPlan] = useState<"premium" | "premium_plus">("premium");
  const quote = useMemo(
    () => institutionalQuote(institutionalPlan, licenses, true),
    [institutionalPlan, licenses],
  );
  const plans: IndividualPlan[] = ["free", "premium", "premium_plus"];

  return (
    <main className="min-h-svh bg-background px-5 py-12 text-foreground sm:px-8 lg:px-16">
      <div className="mx-auto max-w-6xl">
        <header className="mb-12 max-w-2xl">
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-primary">StudyMind AI</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight sm:text-5xl">
            Escolha o espaço certo para aprender.
          </h1>
          <p className="mt-4 text-lg text-muted-foreground">
            Planos transparentes para estudantes e instituições. Esta página é uma simulação
            comercial; nenhum pagamento é realizado.
          </p>
        </header>
        <div
          className="mb-6 flex flex-wrap gap-2 rounded-2xl border bg-card p-2"
          aria-label="Periodicidade"
        >
          {(
            [
              ["monthly", "Mensal"],
              ["annual_installments", "Anual parcelado"],
              ["annual_upfront", "Anual à vista"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              variant={period === value ? "default" : "ghost"}
              onClick={() => setPeriod(value)}
            >
              {label}
            </Button>
          ))}
        </div>
        <section className="grid gap-5 md:grid-cols-3">
          {plans.map((plan) => {
            const data = COMMERCIAL_CONFIG.individual[plan];
            const price = individualPrice(plan, period);
            return (
              <article
                key={plan}
                className={`rounded-3xl border bg-card p-6 shadow-sm ${plan === "premium" ? "border-primary ring-2 ring-primary/20" : ""}`}
              >
                <h2 className="text-2xl font-bold">{data.name}</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {plan === "free"
                    ? "Para começar com tranquilidade."
                    : "Mais recursos para manter seu ritmo."}
                </p>
                <p className="mt-7 text-3xl font-black">
                  {formatBRL(price.totalCents)}
                  <span className="text-sm font-normal text-muted-foreground">
                    /{period === "monthly" ? "mês" : "ano"}
                  </span>
                </p>
                {period !== "monthly" && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    12 parcelas: {formatBRL(price.installments[0] ?? 0)} (ajuste de centavos na
                    última)
                  </p>
                )}
                <ul className="mt-6 space-y-3 text-sm">
                  {[
                    `${data.subjects === null ? "Disciplinas ilimitadas" : `${data.subjects} disciplinas`}`,
                    `${data.storageBytes / 1_000_000_000} GB de armazenamento`,
                    `${data.aiCredits.toLocaleString("pt-BR")} créditos de IA/mês`,
                    "Calendário, Pomodoro e caderno de erros",
                  ].map((item) => (
                    <li key={item} className="flex gap-2">
                      <Check className="size-4 shrink-0 text-primary" />
                      {item}
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-8 w-full"
                  variant={plan === "premium" ? "default" : "outline"}
                >
                  Escolher {data.name}
                  <ArrowRight className="ml-2 size-4" />
                </Button>
              </article>
            );
          })}
        </section>
        <section
          className="mt-16 rounded-3xl border bg-card p-6 sm:p-8"
          aria-labelledby="institutional-title"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-primary">
                <Building2 className="size-4" /> Instituições
              </p>
              <h2 id="institutional-title" className="mt-2 text-3xl font-bold">
                Simule uma contratação para sua instituição
              </h2>
              <p className="mt-2 max-w-2xl text-muted-foreground">
                A tabela começa em 25 licenças e considera 10 meses cobrados, com dois meses
                gratuitos. A simulação não constitui contratação.
              </p>
            </div>
            <ShieldCheck className="size-10 text-primary" aria-hidden />
          </div>
          <div className="mt-8 grid gap-5 sm:grid-cols-3">
            <label className="text-sm font-semibold">
              Licenças
              <input
                className="mt-2 w-full rounded-xl border bg-background px-3 py-2"
                type="number"
                min="1"
                value={licenses}
                onChange={(event) => setLicenses(Number(event.target.value))}
              />
            </label>
            <label className="text-sm font-semibold">
              Plano
              <select
                className="mt-2 w-full rounded-xl border bg-background px-3 py-2"
                value={institutionalPlan}
                onChange={(event) =>
                  setInstitutionalPlan(event.target.value as typeof institutionalPlan)
                }
              >
                <option value="premium">Premium</option>
                <option value="premium_plus">Premium Plus</option>
              </select>
            </label>
            <div className="rounded-2xl bg-primary/10 p-4">
              {quote.eligible ? (
                <>
                  <p className="text-sm text-muted-foreground">Total anual estimado</p>
                  <p className="text-2xl font-black">{formatBRL(quote.totalCents)}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatBRL(quote.monthlyCents)} por aluno/mês · 5% à vista aplicado
                  </p>
                </>
              ) : (
                <p className="text-sm font-semibold">{quote.reason}</p>
              )}
            </div>
          </div>
          <Button className="mt-6" variant="outline">
            Solicitar proposta comercial
          </Button>
        </section>
        <p className="mt-8 text-sm text-muted-foreground">
          Pagamentos, contratos, impostos e integração com gateway ainda dependem de configuração
          externa e aprovação comercial/jurídica.
        </p>
      </div>
    </main>
  );
}
