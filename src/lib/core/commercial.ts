export type IndividualPlan = "free" | "premium" | "premium_plus";
export type BillingPeriod = "monthly" | "annual_installments" | "annual_upfront";
export type InstitutionalPlan = "premium" | "premium_plus";

export const COMMERCIAL_CONFIG = {
  monthlyDiscountPercent: 12,
  individual: {
    free: {
      name: "Free",
      monthlyCents: 0,
      subjects: 3,
      storageBytes: 1_000_000_000,
      aiCredits: 15,
    },
    premium: {
      name: "Premium",
      monthlyCents: 2_990,
      subjects: 15,
      storageBytes: 10_000_000_000,
      aiCredits: 200,
    },
    premium_plus: {
      name: "Premium Plus",
      monthlyCents: 4_990,
      subjects: null,
      storageBytes: 30_000_000_000,
      aiCredits: 600,
    },
  },
  institutional: {
    premium: [
      { minimum: 25, monthlyCents: 2_490 },
      { minimum: 50, monthlyCents: 2_290 },
      { minimum: 100, monthlyCents: 1_990 },
      { minimum: 300, monthlyCents: 1_790 },
    ],
    premium_plus: [
      { minimum: 25, monthlyCents: 3_990 },
      { minimum: 50, monthlyCents: 3_690 },
      { minimum: 100, monthlyCents: 3_390 },
      { minimum: 300, monthlyCents: 2_990 },
    ],
  },
  pilot: { maxStudents: 30, durationDays: 30, aiCredits: 100, storageBytes: 2_000_000_000 },
} as const;

export function formatBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

function splitCents(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const remainder = total - base * parts;
  return Array.from({ length: parts }, (_, index) => base + (index < remainder ? 1 : 0));
}

export function individualPrice(plan: IndividualPlan, period: BillingPeriod) {
  const monthly = COMMERCIAL_CONFIG.individual[plan].monthlyCents;
  if (period === "monthly")
    return { totalCents: monthly, installments: [monthly], discountCents: 0 };
  const annual = monthly * 10;
  const totalCents = period === "annual_upfront" ? Math.round(annual * 0.95) : annual;
  return {
    totalCents,
    installments: splitCents(totalCents, 12),
    discountCents: monthly * 12 - totalCents,
  };
}

export function institutionalMonthlyPrice(
  plan: InstitutionalPlan,
  licenses: number,
): number | null {
  if (!Number.isInteger(licenses) || licenses < 25) return null;
  const tier = COMMERCIAL_CONFIG.institutional[plan]
    .filter((item) => licenses >= item.minimum)
    .at(-1);
  return tier?.monthlyCents ?? null;
}

export function institutionalQuote(plan: InstitutionalPlan, licenses: number, upfront: boolean) {
  const monthlyCents = institutionalMonthlyPrice(plan, licenses);
  if (monthlyCents === null)
    return { eligible: false as const, reason: "A tabela institucional começa em 25 licenças." };
  const totalBeforeDiscountCents = monthlyCents * licenses * 10;
  const additionalDiscountCents =
    upfront && totalBeforeDiscountCents >= 800_000
      ? Math.round(totalBeforeDiscountCents * 0.05)
      : 0;
  const totalCents = totalBeforeDiscountCents - additionalDiscountCents;
  return {
    eligible: true as const,
    monthlyCents,
    totalBeforeDiscountCents,
    freeMonthsValueCents: monthlyCents * licenses * 2,
    additionalDiscountCents,
    totalCents,
    installments: splitCents(totalCents, 12),
  };
}

export function pilotStatus(startDate: string, today = new Date()) {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + COMMERCIAL_CONFIG.pilot.durationDays);
  return {
    startsAt: start,
    endsAt: end,
    active: today >= start && today < end,
    expired: today >= end,
  };
}

export function canUseStorage(usedBytes: number, incomingBytes: number, limitBytes: number) {
  return usedBytes >= 0 && incomingBytes >= 0 && usedBytes + incomingBytes <= limitBytes;
}
