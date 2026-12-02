import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  Cloud,
  Compass,
  Crown,
  GraduationCap,
  Layers,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  WandSparkles,
  Zap,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTheme } from "@/hooks/use-theme";
import {
  COMMERCIAL_CONFIG,
  formatBRL,
  individualPrice,
  institutionalQuote,
  type BillingPeriod,
  type IndividualPlan,
} from "@/lib/core/commercial";
import "./-planos.css";

export const Route = createFileRoute("/planos")({
  head: () => ({
    meta: [
      { title: "Planos — StudyMind AI" },
      {
        name: "description",
        content:
          "Um plano para cada jeito de aprender. Conheça o StudyMind AI e simule licenças para sua instituição.",
      },
    ],
  }),
  component: Plans,
});

const presentation = {
  free: {
    icon: Compass,
    label: "O primeiro passo",
    description: "Um começo leve para encontrar seu ritmo.",
    action: "Começar com Free",
  },
  premium: {
    icon: Zap,
    label: "Seu próximo nível",
    description: "Mais espaço para suas ideias irem mais longe.",
    action: "Conhecer Premium",
  },
  premium_plus: {
    icon: Crown,
    label: "Novas possibilidades",
    description: "Para quem quer ampliar seus horizontes.",
    action: "Conhecer Premium Plus",
  },
};

function Plans() {
  const { dark, toggle } = useTheme();
  const [period, setPeriod] = useState<BillingPeriod>("monthly");
  const [licenses, setLicenses] = useState(30);
  const [plan, setPlan] = useState<"premium" | "premium_plus">("premium");
  const [upfront, setUpfront] = useState(true);
  const [selected, setSelected] = useState<IndividualPlan | "institution" | null>(null);
  const quote = institutionalQuote(plan, licenses, upfront);
  const selectedPrice =
    selected && selected !== "institution" ? individualPrice(selected, period) : null;

  return (
    <div className="plans-page">
      <div className="plans-ambient" aria-hidden="true">
        <i />
        <i />
        <span />
      </div>
      <header className="plans-nav">
        <Logo />
        <nav aria-label="Navegação de planos">
          <a className="plans-institution-link" href="#instituicoes">
            Para instituições <ArrowRight size={14} />
          </a>
          <button
            className="plans-theme"
            onClick={toggle}
            aria-label={dark ? "Ativar tema claro" : "Ativar tema escuro"}
          >
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <Link to="/login" className="plans-login">
            Entrar <ArrowRight size={15} />
          </Link>
        </nav>
      </header>

      <main id="conteudo" className="plans-main">
        <section className="plans-hero" aria-labelledby="plans-title">
          <div className="plans-hero-art" aria-hidden="true">
            <div className="plans-orbit" />
            <div className="plans-orbit plans-orbit-inner" />
            <span className="plans-floating plans-floating-book">
              <BookOpen />
            </span>
            <span className="plans-floating plans-floating-spark">
              <Sparkles />
            </span>
            <span className="plans-floating plans-floating-cap">
              <GraduationCap />
            </span>
          </div>
          <span className="plans-eyebrow">
            <i /> SEU FUTURO COMEÇA COM UM PASSO
          </span>
          <h1 id="plans-title">
            Seu potencial.
            <br />
            <span>Mais espaço para crescer.</span>
          </h1>
          <p>
            Organize suas ideias, encontre seu foco e transforme
            <br className="plans-desktop-break" /> curiosidade em conhecimento. No seu ritmo.
          </p>
          <a className="plans-hero-link" href="#planos">
            Encontre seu plano <ArrowDown size={15} />
          </a>
        </section>

        <section id="planos" aria-label="Planos individuais" className="plans-pricing">
          <div className="plans-billing-row">
            <div className="plans-billing" role="group" aria-label="Modalidade de contratação">
              {(
                [
                  ["monthly", "Mensal"],
                  ["annual_installments", "Anual parcelado"],
                  ["annual_upfront", "Anual à vista"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  aria-pressed={period === value}
                  onClick={() => setPeriod(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="plans-saving">
              <Sparkles size={14} /> No anual, 2 meses por nossa conta
            </span>
          </div>
          <div className="plans-grid">
            {(["free", "premium", "premium_plus"] as const).map((key, index) => {
              const data = COMMERCIAL_CONFIG.individual[key];
              const info = presentation[key];
              const Icon = info.icon;
              const price = individualPrice(key, period);
              const annual = period !== "monthly" && key !== "free";
              return (
                <article
                  key={key}
                  className={`plans-card plans-card-${key}`}
                  style={{ animationDelay: `${index * 110}ms` }}
                >
                  {key === "premium" && (
                    <div className="plans-featured">
                      <Sparkles size={12} /> MAIS ESPAÇO PARA EVOLUIR
                    </div>
                  )}
                  <div className="plans-card-content">
                    <div className="plans-card-heading">
                      <span className="plans-icon">
                        <Icon size={23} />
                      </span>
                      <span>{info.label}</span>
                    </div>
                    <h2>{data.name}</h2>
                    <p className="plans-description">{info.description}</p>
                    <div className="plans-price-block" key={period}>
                      <div className="plans-price">
                        <span>R$</span>
                        <strong>
                          {(price.totalCents / 100).toLocaleString("pt-BR", {
                            minimumFractionDigits: 2,
                          })}
                        </strong>
                        <span>/{annual ? "ano" : "mês"}</span>
                      </div>
                      <p className="plans-price-caption">
                        {annual
                          ? period === "annual_upfront"
                            ? "Pagamento único · 12 meses de acesso"
                            : "Compromisso anual · dividido em 12 vezes"
                          : key === "free"
                            ? "Grátis para começar. Sem cartão."
                            : "Contratação mensal, sem desconto anual."}
                      </p>
                      <div className="plans-price-detail">
                        {annual && (
                          <>
                            <span>Economize {formatBRL(price.discountCents)}/ano</span>
                            {period === "annual_installments" && (
                              <small>
                                Parcelas de {formatBRL(Math.min(...price.installments))} a{" "}
                                {formatBRL(Math.max(...price.installments))}
                              </small>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    {key === "free" ? (
                      <Link className="plans-cta" to="/cadastro">
                        {info.action}
                        <ArrowRight size={17} />
                      </Link>
                    ) : (
                      <button className="plans-cta" onClick={() => setSelected(key)}>
                        {info.action}
                        <ArrowRight size={17} />
                      </button>
                    )}
                    <div className="plans-features-label">SEU ESPAÇO INCLUI</div>
                    <ul className="plans-features">
                      <li>
                        <Layers />
                        <span>
                          {data.subjects === null ? (
                            "Disciplinas ilimitadas"
                          ) : (
                            <>
                              <strong>{data.subjects} disciplinas</strong> para organizar
                            </>
                          )}
                        </span>
                      </li>
                      <li>
                        <Cloud />
                        <span>
                          <strong>{data.storageBytes / 1_000_000_000} GB</strong> de armazenamento
                        </span>
                      </li>
                      <li>
                        <WandSparkles />
                        <span>
                          <strong>{data.aiCredits.toLocaleString("pt-BR")} créditos</strong> de IA
                          por mês
                        </span>
                      </li>
                      <li>
                        <Check />
                        <span>Calendário e sessões Pomodoro</span>
                      </li>
                      <li>
                        <Check />
                        <span>Caderno de erros</span>
                      </li>
                    </ul>
                  </div>
                  <div className="plans-card-bottom" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                </article>
              );
            })}
          </div>
          <div className="plans-reassurance">
            <span>
              <ShieldCheck /> Seus dados continuam seus
            </span>
            <span>
              <Compass /> Aprenda no seu ritmo
            </span>
            <span>
              <BookOpen /> Feito para sua rotina
            </span>
          </div>
          <p className="plans-preview">
            Prévia comercial. Os planos pagos ainda não estão disponíveis para contratação. Nenhuma
            cobrança será realizada.
          </p>
        </section>

        <section
          id="instituicoes"
          className="plans-institution"
          aria-labelledby="institutional-title"
        >
          <div className="plans-institution-copy">
            <span className="plans-section-label">
              <Building2 size={15} /> STUDYMIND PARA INSTITUIÇÕES
            </span>
            <h2 id="institutional-title">
              Grandes ideias.
              <br />
              <span>Construídas em conjunto.</span>
            </h2>
            <p>
              Um espaço de aprendizado para cada estudante. Explore as possibilidades para sua
              escola, curso ou universidade.
            </p>
            <ul>
              <li>
                <Check /> Contas individuais para os estudantes
              </li>
              <li>
                <Check /> Valores por faixa de licenças
              </li>
              <li>
                <Check /> 12 meses de acesso, pelo preço de 10
              </li>
            </ul>
            <div className="plans-campus" aria-hidden="true">
              <span>
                <Building2 />
              </span>
              <i />
              <i />
              <i />
              <i />
              <GraduationCap />
            </div>
          </div>
          <div className="plans-calculator">
            <div className="plans-calculator-heading">
              <span className="plans-icon">
                <Building2 size={21} />
              </span>
              <div>
                <h3>Uma simulação, muitas possibilidades.</h3>
                <p>Personalize para sua instituição.</p>
              </div>
            </div>
            <div className="plans-fields">
              <label>
                Quantidade de estudantes
                <input
                  type="number"
                  min="1"
                  max="100000"
                  step="1"
                  value={licenses || ""}
                  onChange={(event) => setLicenses(Number(event.target.value))}
                />
              </label>
              <label>
                Plano institucional
                <select
                  value={plan}
                  onChange={(event) => setPlan(event.target.value as typeof plan)}
                >
                  <option value="premium">Premium</option>
                  <option value="premium_plus">Premium Plus</option>
                </select>
              </label>
            </div>
            <div className="plans-payment" role="group" aria-label="Pagamento institucional">
              <button aria-pressed={upfront} onClick={() => setUpfront(true)}>
                À vista
              </button>
              <button aria-pressed={!upfront} onClick={() => setUpfront(false)}>
                12 parcelas
              </button>
            </div>
            <div className="plans-quote" aria-live="polite" aria-atomic="true">
              {quote.eligible ? (
                <>
                  <div className="plans-quote-label">
                    <span>INVESTIMENTO ANUAL ESTIMADO</span>
                    <Sparkles size={17} />
                  </div>
                  <strong key={`${licenses}-${plan}-${upfront}`}>
                    {formatBRL(quote.totalCents)}
                  </strong>
                  <p>{formatBRL(quote.monthlyCents)} por estudante/mês na tabela comercial</p>
                  <hr />
                  <div className="plans-quote-line">
                    <span>Dois meses gratuitos</span>
                    <b>− {formatBRL(quote.freeMonthsValueCents)}</b>
                  </div>
                  {quote.additionalDiscountCents > 0 && (
                    <div className="plans-quote-line">
                      <span>Desconto de 5% à vista</span>
                      <b>− {formatBRL(quote.additionalDiscountCents)}</b>
                    </div>
                  )}
                  {!upfront && (
                    <div className="plans-quote-line">
                      <span>12 parcelas de</span>
                      <b>{formatBRL(quote.installments[0] ?? 0)}</b>
                    </div>
                  )}
                </>
              ) : (
                <p>{quote.reason} Para outras quantidades, consulte condições comerciais.</p>
              )}
            </div>
            <button
              className="plans-cta"
              disabled={!quote.eligible}
              onClick={() => setSelected("institution")}
            >
              Ver resumo da simulação <ArrowRight size={17} />
            </button>
            <p className="plans-calculator-note">
              Simular não gera cobrança nem contratação. O desconto adicional de 5% vale para
              pagamento integral antecipado de contratos a partir de R$ 8.000, após os dois meses
              gratuitos.
            </p>
          </div>
        </section>

        <section className="plans-faq" aria-labelledby="faq-title">
          <div>
            <span className="plans-section-label">TUDO MAIS CLARO</span>
            <h2 id="faq-title">
              Ainda tem
              <br />
              <span>alguma dúvida?</span>
            </h2>
            <p>Os detalhes que ajudam você a escolher.</p>
          </div>
          <div className="plans-faq-items">
            {[
              [
                "Como funciona o desconto anual?",
                "O anual oferece 12 meses pelo preço de 10 mensalidades. No pagamento integral à vista, há mais 5% de desconto. O anual parcelado é um compromisso de 12 meses, não uma assinatura mensal.",
              ],
              [
                "Posso contratar um plano pago agora?",
                "Por enquanto, esta é uma prévia dos planos. A contratação e os pagamentos ainda não estão habilitados. Você pode criar uma conta Free ou explorar a demonstração sem realizar nenhuma cobrança.",
              ],
              [
                "O que são os créditos de IA?",
                "São a franquia mensal prevista para os recursos de inteligência artificial. Os custos por operação e as condições de uso serão apresentados antes da disponibilização comercial dos planos.",
              ],
              [
                "Como funcionam renovação e cancelamento?",
                "As condições de renovação e cancelamento serão apresentadas antes de qualquer contratação. Esta simulação não ativa assinatura nem renovação automática.",
              ],
            ].map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <ChevronDown size={18} />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="plans-footer">
        <Logo />
        <span>Conhecimento transforma. Um passo de cada vez.</span>
        <Link to="/privacidade">
          Privacidade <ArrowRight size={13} />
        </Link>
      </footer>
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {selected === "institution"
                ? "Sua simulação institucional"
                : selected
                  ? COMMERCIAL_CONFIG.individual[selected].name
                  : "Plano"}
            </DialogTitle>
            <DialogDescription>
              {selected === "institution"
                ? "Uma estimativa para planejar o próximo passo. Não constitui proposta formal ou contratação."
                : "Este plano ainda não está disponível para contratação. Nenhuma assinatura ou cobrança será criada."}
            </DialogDescription>
          </DialogHeader>
          {selected === "institution" && quote.eligible ? (
            <div className="plans-dialog-summary">
              <p>
                {licenses} estudantes · {COMMERCIAL_CONFIG.individual[plan].name}
              </p>
              <strong>{formatBRL(quote.totalCents)}</strong>
              <p>12 meses · {upfront ? "pagamento à vista" : "12 parcelas"}</p>
            </div>
          ) : (
            selectedPrice && (
              <div className="plans-dialog-summary">
                <strong>{formatBRL(selectedPrice.totalCents)}</strong>
                <p>
                  {period === "monthly"
                    ? "Valor mensal previsto"
                    : "Valor total previsto para 12 meses"}
                </p>
              </div>
            )
          )}
          <Button variant="outline" onClick={() => setSelected(null)}>
            Entendi
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
