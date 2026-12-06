import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  Compass,
  Crown,
  CreditCard,
  LockKeyhole,
  GraduationCap,
  Layers,
  Moon,
  BadgePercent,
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
        content: "Um plano para cada jeito de aprender. Conheça os planos do StudyMind AI.",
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
    action: "Assinar Premium",
  },
  premium_plus: {
    icon: Crown,
    label: "Novas possibilidades",
    description: "Para quem quer ampliar seus horizontes.",
    action: "Assinar Premium Plus",
  },
};

function Plans() {
  const { dark, toggle } = useTheme();
  const pageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pageRef.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("plans-in-view");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12 },
    );
    pageRef.current
      .querySelectorAll(".plans-reassurance, .plans-faq, .plans-footer")
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);
  const [period, setPeriod] = useState<BillingPeriod>("monthly");
  const [selected, setSelected] = useState<IndividualPlan | null>(null);
  const selectedPrice = selected ? individualPrice(selected, period) : null;

  return (
    <div className="plans-page" ref={pageRef}>
      <div className="plans-ambient" aria-hidden="true">
        <i />
        <i />
        <span />
      </div>
      <header className="plans-nav">
        <Logo />
        <nav aria-label="Navegação de planos">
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
                  {period === "monthly" && key !== "free" && (
                    <div className="plans-monthly-offer" title="Desconto já incluído no preço">
                      <BadgePercent size={25} aria-hidden="true" />
                      <strong>{COMMERCIAL_CONFIG.monthlyDiscountPercent}% DE DESCONTO</strong>
                    </div>
                  )}
                  {key === "premium" && period !== "monthly" && (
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
                            : "Contratação mensal com 12% de desconto."}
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
                          por mês · 1 por uso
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
                "Cada uso de uma função de IA consome 1 crédito: mensagem ao assistente, geração de conteúdo, correção, pesquisa acadêmica com IA, transcrição ou narração de podcast. Chamadas internas não cobram créditos extras. Os tokens do provedor não alteram esse valor. Créditos renovam no primeiro dia de cada mês (UTC), sem acumular. Ferramentas manuais e abrir conteúdos salvos não consomem créditos. Uma solicitação enviada ao provedor consome o crédito mesmo se houver falha ou cancelamento.",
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
        <DialogContent className="plans-checkout">
          {selected && selectedPrice ? (
            <div className="checkout-layout">
              <aside className="checkout-summary">
                <span className="checkout-eyebrow">
                  <Sparkles size={15} /> SEU PRÓXIMO PASSO
                </span>
                <span className="checkout-plan-icon">
                  {selected === "premium_plus" ? <Crown size={29} /> : <Zap size={29} />}
                </span>
                <h2>
                  Mais espaço para
                  <br />o seu futuro.
                </h2>
                <p>Organize suas ideias e dê um novo ritmo aos seus estudos.</p>
                <div className="checkout-plan-name">
                  StudyMind <strong>{COMMERCIAL_CONFIG.individual[selected].name}</strong>
                </div>
                <ul className="checkout-benefits">
                  <li>
                    <Check size={16} />
                    {COMMERCIAL_CONFIG.individual[selected].subjects === null
                      ? "Disciplinas ilimitadas"
                      : `${COMMERCIAL_CONFIG.individual[selected].subjects} disciplinas para organizar`}
                  </li>
                  <li>
                    <Check size={16} />
                    {COMMERCIAL_CONFIG.individual[selected].storageBytes / 1_000_000_000} GB para
                    seus materiais
                  </li>
                  <li>
                    <Check size={16} />
                    {COMMERCIAL_CONFIG.individual[selected].aiCredits.toLocaleString("pt-BR")}{" "}
                    créditos de IA por mês
                  </li>
                  <li>
                    <Check size={16} />
                    Calendário, Pomodoro e caderno de erros
                  </li>
                </ul>
                <div className="checkout-summary-footer">
                  <BookOpen size={18} />
                  <span>
                    Seu aprendizado.
                    <br />
                    <strong>No seu ritmo.</strong>
                  </span>
                </div>
              </aside>
              <section className="checkout-details">
                <DialogHeader>
                  <span className="checkout-eyebrow">ASSINATURA · PRÉVIA</span>
                  <DialogTitle>Seu plano, do seu jeito</DialogTitle>
                  <DialogDescription>
                    Confira os detalhes do {COMMERCIAL_CONFIG.individual[selected].name}.
                  </DialogDescription>
                </DialogHeader>
                <fieldset className="checkout-periods">
                  <legend>1. Escolha o período</legend>
                  {(
                    [
                      ["monthly", "Mensal"],
                      ["annual_installments", "Anual parcelado"],
                      ["annual_upfront", "Anual à vista"],
                    ] as const
                  ).map(([value, label]) => (
                    <label key={value} className={period === value ? "is-selected" : ""}>
                      <input
                        type="radio"
                        name="checkout-period"
                        value={value}
                        checked={period === value}
                        onChange={() => setPeriod(value)}
                      />
                      <span>{label}</span>
                      {value === "annual_upfront" && <small>Maior economia</small>}
                    </label>
                  ))}
                </fieldset>
                <div className="checkout-payment">
                  <h3>2. Pagamento</h3>
                  <div className="checkout-payment-preview">
                    <CreditCard size={21} />
                    <span>
                      Forma de pagamento<small>Disponível no lançamento</small>
                    </span>
                    <LockKeyhole size={16} />
                  </div>
                </div>
                <div className="checkout-total">
                  <div>
                    <span>
                      {period === "monthly" ? "Total mensal previsto" : "Total anual previsto"}
                    </span>
                    <strong>{formatBRL(selectedPrice.totalCents)}</strong>
                  </div>
                  {selectedPrice.discountCents > 0 && (
                    <p>
                      Economia de {formatBRL(selectedPrice.discountCents)} por{" "}
                      {period === "monthly" ? "mês · 12% de desconto" : "ano"}
                    </p>
                  )}
                  <small>
                    {period === "monthly"
                      ? "Cobrança mensal"
                      : period === "annual_upfront"
                        ? "Pagamento único · 12 meses de acesso"
                        : `12 parcelas de ${formatBRL(Math.min(...selectedPrice.installments))} a ${formatBRL(Math.max(...selectedPrice.installments))}`}
                  </small>
                </div>
                <div className="checkout-notice">
                  <ShieldCheck size={18} />
                  <p>
                    Estamos preparando tudo por aqui. Esta é uma prévia: nenhuma assinatura ou
                    cobrança será criada.
                  </p>
                </div>
                <Button className="checkout-submit" disabled>
                  <LockKeyhole size={16} />
                  Assinaturas em breve
                </Button>
                <button className="checkout-back" onClick={() => setSelected(null)}>
                  Voltar aos planos
                </button>
              </section>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
