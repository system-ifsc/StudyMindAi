import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adminRequest } from "@/lib/repo/admin-client";
import { COMMERCIAL_CONFIG, type IndividualPlan } from "@/lib/core/commercial";
import { MAX_CREDIT_BALANCE, type CreditBalance } from "@/lib/core/credits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export function AdminPlanEditor({ id, disabled }: { id: string; disabled: boolean }) {
  const qc = useQueryClient();
  const balance = useQuery({
    queryKey: ["admin-plan", id],
    queryFn: () => adminRequest<CreditBalance>({ action: "plan_status", id }),
  });
  const [plan, setPlan] = useState<IndividualPlan | null>(null);
  const [reason, setReason] = useState("");
  const [expiration, setExpiration] = useState("");
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [grantReason, setGrantReason] = useState("");
  const [grantId, setGrantId] = useState(() => crypto.randomUUID());
  const quantity = Number(amount);
  const validAmount =
    Number.isSafeInteger(quantity) && quantity > 0 && quantity <= MAX_CREDIT_BALANCE;
  async function grant() {
    if (!validAmount || grantReason.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      await adminRequest({
        action: "credit_grant",
        id,
        amount: quantity,
        request_id: grantId,
        reason: grantReason,
      });
      setAmount("");
      setGrantReason("");
      setGrantId(crypto.randomUUID());
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-plan", id] }),
        qc.invalidateQueries({ queryKey: ["credit-balance", id] }),
      ]);
      toast.success("Créditos adicionados à conta.");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    try {
      await adminRequest({
        action: "plan",
        id,
        plan: plan ?? balance.data?.plan ?? "free",
        expires_at: expiration ? new Date(`${expiration}T23:59:59Z`).toISOString() : null,
        reason,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-plan", id] }),
        qc.invalidateQueries({ queryKey: ["credit-balance", id] }),
      ]);
      toast.success("Plano atualizado. O consumo do mês foi preservado.");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="glass-panel space-y-3 rounded-xl border p-4">
      <h3 className="font-semibold">Plano e créditos</h3>
      <p className="text-sm text-muted-foreground">
        {balance.data
          ? `${COMMERCIAL_CONFIG.individual[balance.data.plan].name}: ${balance.data.remaining} de ${balance.data.allowance} créditos disponíveis.`
          : balance.isError
            ? "Não foi possível consultar o plano."
            : "Consultando plano…"}
      </p>
      <p className="text-xs text-muted-foreground">
        Créditos extras disponíveis: {balance.data?.bonusRemaining?.toLocaleString("pt-BR") ?? "0"}.
        Os extras não expiram e são usados após a franquia do plano.
      </p>
      <fieldset className="space-y-3 rounded-xl border p-4" disabled={disabled || busy}>
        <legend className="px-1 text-sm font-semibold">Adicionar créditos</legend>
        <label className="block text-sm">
          Quantidade de créditos
          <Input
            type="number"
            min={1}
            max={MAX_CREDIT_BALANCE}
            step={1}
            inputMode="numeric"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setGrantId(crypto.randomUUID());
            }}
          />
        </label>
        <Input
          aria-label="Motivo da concessão de créditos"
          placeholder="Motivo da concessão (registrado em auditoria)"
          maxLength={500}
          value={grantReason}
          onChange={(e) => setGrantReason(e.target.value)}
        />
        <Button
          disabled={
            disabled || busy || !validAmount || grantReason.trim().length < 3 || !balance.data
          }
          onClick={() => void grant()}
        >
          Adicionar créditos
        </Button>
        <p className="text-xs text-muted-foreground">
          Adiciona a quantidade informada ao saldo, sem substituir os créditos existentes ou alterar
          o plano.
        </p>
      </fieldset>
      <label className="block text-sm">
        Novo plano
        <select
          className="mt-1 h-10 w-full rounded-lg border px-3"
          value={plan ?? balance.data?.plan ?? "free"}
          disabled={disabled || busy}
          onChange={(e) => setPlan(e.target.value as IndividualPlan)}
        >
          {(["free", "premium", "premium_plus"] as const).map((key) => (
            <option key={key} value={key}>
              {COMMERCIAL_CONFIG.individual[key].name} ·{" "}
              {COMMERCIAL_CONFIG.individual[key].aiCredits} créditos/mês
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        Válido até (opcional, UTC)
        <Input
          type="date"
          value={expiration}
          disabled={disabled || busy}
          onChange={(e) => setExpiration(e.target.value)}
        />
      </label>
      <Input
        aria-label="Motivo da alteração do plano"
        placeholder="Motivo da alteração (registrado em auditoria)"
        maxLength={500}
        value={reason}
        disabled={disabled || busy}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button
        disabled={disabled || busy || reason.trim().length < 3 || !balance.data}
        onClick={() => void save()}
      >
        Aplicar plano
      </Button>
      <p className="text-xs text-muted-foreground">
        Atribuição administrativa. Não realiza cobrança financeira nem reinicia os créditos usados
        neste mês.
      </p>
    </div>
  );
}
