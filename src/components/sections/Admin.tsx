import { AdminPlanEditor } from "./AdminPlanEditor";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Users,
  Radio,
  ShieldBan,
  MailQuestion,
  BookOpen,
  Timer,
  Search,
  RefreshCw,
  ShieldCheck,
  Download,
  Ban,
  Unlock,
  LogOut,
  Trash2,
  Pencil,
  History,
  Eye,
  MessageSquare,
} from "lucide-react";
import { toast } from "sonner";
import { useRepo, useProfile } from "@/hooks/use-data";
import { useAdminAccess } from "@/hooks/use-admin";
import { adminRequest, adminFetch } from "@/lib/repo/admin-client";
import {
  accountOnline,
  accountBanned,
  selectableAdminAccounts,
  adminBulkRequests,
  type AdminRequest,
} from "@/lib/core/admin";
import { TABLES, type TableName } from "@/lib/core/types";
import type {
  AdminAccount,
  AdminAccounts,
  AdminDetail,
  AdminAudit,
  AdminFeedback,
} from "@/lib/repo/admin";
import { Panel, Spin } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import "./Admin.css";

const tableNames: Record<TableName, string> = {
  subjects: "Disciplinas",
  tasks: "Atividades",
  study_sessions: "Sessões de estudo",
  flashcards: "Flashcards",
  goals: "Metas",
  materials: "Materiais",
  quiz_answers: "Respostas de exercícios",
  study_conversations: "Conversas",
  study_messages: "Mensagens",
  study_message_sources: "Fontes das mensagens",
  study_message_feedback: "Avaliações das mensagens",
  generated_question_sets: "Simulados",
  generated_questions: "Questões geradas",
  generated_question_options: "Alternativas",
  generated_question_sources: "Fontes das questões",
  question_attempts: "Tentativas de simulados",
  question_attempt_answers: "Respostas dos simulados",
  material_files: "Arquivos originais",
};
const actionNames = {
  ban: "Banir conta",
  unban: "Desbloquear conta",
  revoke: "Encerrar sessões",
  delete: "Excluir conta",
  profile: "Editar perfil",
  export: "Exportar dados",
};
type Action = keyof typeof actionNames;
const date = (value: string | null) =>
  value ? new Date(value).toLocaleString("pt-BR") : "Não registrado";
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Status({ user }: { user: AdminAccount }) {
  const banned = accountBanned(user.banned_until);
  const online = !banned && accountOnline(user.last_seen);
  return (
    <span className={`admin-status ${banned ? "is-banned" : online ? "is-online" : ""}`}>
      <i />
      {banned ? "Banida" : online ? "Online" : user.confirmed ? "Offline" : "E-mail pendente"}
    </span>
  );
}
function Pager({
  page,
  total,
  size,
  onChange,
}: {
  page: number;
  total: number;
  size: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="admin-pagination">
      <span>
        {total} registro{total === 1 ? "" : "s"} · página {page} de{" "}
        {Math.max(1, Math.ceil(total / size))}
      </span>
      <div>
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Anterior
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page * size >= total}
          onClick={() => onChange(page + 1)}
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}
export function Admin() {
  const repo = useRepo(),
    ownProfile = useProfile(),
    qc = useQueryClient();
  const access = useAdminAccess(repo.mode === "real", ownProfile.data?.id);
  const allowed = repo.mode === "real" && access.data?.admin === true;
  const [tab, setTab] = useState<"accounts" | "audit" | "feedback">("accounts");
  const [searchText, setSearchText] = useState(""),
    [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "online" | "banned" | "unconfirmed">("all");
  const [page, setPage] = useState(1),
    [auditPage, setAuditPage] = useState(1);
  const [feedbackPage, setFeedbackPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"profile" | "data">("profile");
  const [table, setTable] = useState<TableName>("subjects"),
    [recordPage, setRecordPage] = useState(1);
  const [checked, setChecked] = useState<Record<string, AdminAccount>>({});
  const [progress, setProgress] = useState(0);
  const [command, setCommand] = useState<{
    action: Action;
    user: AdminAccount;
    users?: AdminAccount[];
  } | null>(null);
  const [reason, setReason] = useState(""),
    [confirmation, setConfirmation] = useState("");
  const [days, setDays] = useState(7),
    [name, setName] = useState(""),
    [objective, setObjective] = useState("");
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const queryKey = ["admin", ownProfile.data?.id];
  const accounts = useQuery({
    queryKey: [...queryKey, "accounts", search, filter, page],
    queryFn: () => adminRequest<AdminAccounts>({ action: "accounts", search, filter, page }),
    enabled: allowed,
    refetchInterval: 15000,
    retry: false,
  });
  const feedback = useQuery({
    queryKey: [...queryKey, "feedback", feedbackPage],
    queryFn: () =>
      adminRequest<{ rows: AdminFeedback[]; total: number }>({
        action: "feedback",
        page: feedbackPage,
      }),
    enabled: allowed && tab === "feedback",
    refetchInterval: 15000,
    retry: false,
  });
  const audit = useQuery({
    queryKey: [...queryKey, "audit", auditPage],
    queryFn: () =>
      adminRequest<{ rows: AdminAudit[]; total: number }>({ action: "audit", page: auditPage }),
    enabled: allowed && tab === "audit",
    refetchInterval: 15000,
    retry: false,
  });
  const detail = useQuery({
    queryKey: [...queryKey, "detail", selected],
    queryFn: () => adminRequest<AdminDetail>({ action: "detail", id: selected! }),
    enabled: allowed && Boolean(selected),
    retry: false,
  });
  const records = useQuery({
    queryKey: [...queryKey, "records", selected, table, recordPage],
    queryFn: () =>
      adminRequest<{ rows: Record<string, unknown>[]; total: number }>({
        action: "records",
        id: selected!,
        table,
        page: recordPage,
      }),
    enabled: allowed && Boolean(selected) && detailTab === "data",
    retry: false,
  });
  function open(action: Action, user: AdminAccount) {
    setCommand({ action, user });
    setReason("");
    setConfirmation("");
    setDays(7);
    setError("");
    setName(detail.data?.profile.display_name || user.name);
    setObjective(detail.data?.profile.objective || "");
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!command || pending) return;
    setPending(true);
    setError("");
    try {
      if (command.users && (command.action === "ban" || command.action === "delete")) {
        const requests = adminBulkRequests(
          ownProfile.data!.id,
          command.users,
          command.action,
          reason,
          days,
          confirmation,
        );
        const failed: AdminAccount[] = [];
        const completed: string[] = [];
        setProgress(0);
        for (const [index, request] of requests.entries()) {
          try {
            await adminRequest(request);
            if ("id" in request) completed.push(request.id);
          } catch {
            if ("id" in request) {
              const account = command.users.find((user) => user.id === request.id);
              if (account) failed.push(account);
            }
          }
          setProgress(index + 1);
        }
        setChecked((previous) =>
          Object.fromEntries(Object.entries(previous).filter(([id]) => !completed.includes(id))),
        );
        await qc.invalidateQueries({ queryKey });
        if (failed.length) {
          setCommand({ ...command, user: failed[0]!, users: failed });
          setError(
            `${completed.length} concluída(s). ${failed.length} conta(s) não puderam ser processadas. Confira a conexão e tente novamente apenas nas contas restantes.`,
          );
        } else {
          setCommand(null);
          toast.success(
            `${completed.length} conta(s) ${command.action === "ban" ? "banida(s)" : "excluída(s)"}.`,
          );
        }
        return;
      }
      const base = { id: command.user.id, reason };
      let request: AdminRequest;
      switch (command.action) {
        case "ban":
          request = { ...base, action: "ban", days: days as 1 | 7 | 30 | 36500 };
          break;
        case "delete":
          request = { ...base, action: "delete", confirmation: confirmation as "APAGAR" };
          break;
        case "profile":
          request = { ...base, action: "profile", name, objective };
          break;
        default:
          request = { ...base, action: command.action };
      }
      const result = await adminRequest<unknown>(request);
      if (command.action === "export")
        download(
          new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }),
          `studymind-dados-${command.user.id}.json`,
        );
      if (command.action === "delete") setSelected(null);
      setCommand(null);
      await qc.invalidateQueries({ queryKey });
      toast.success(command.action === "export" ? "Dados exportados" : "Operação concluída");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir.");
    } finally {
      setPending(false);
    }
  }
  async function downloadFile(row: Record<string, unknown>) {
    if (!selected || typeof row["id"] !== "string") return;
    try {
      const response = await adminFetch({ action: "download", id: selected, file_id: row["id"] });
      download(await response.blob(), String(row["original_name"] || `arquivo-${row["id"]}`));
    } catch (err) {
      toast.error((err as Error).message);
    }
  }
  if (repo.mode === "demo") return <Panel>Administração indisponível na demonstração.</Panel>;
  if (access.isPending || ownProfile.isPending)
    return (
      <Panel>
        <Spin />
        Verificando acesso…
      </Panel>
    );
  if (!allowed)
    return (
      <Panel>
        <ShieldCheck className="mb-3 size-7" />
        <h2>Acesso restrito</h2>
        <p className="text-sm text-muted-foreground">
          Esta área está disponível somente para administradores autorizados no servidor.
        </p>
      </Panel>
    );
  const eligible = selectableAdminAccounts(ownProfile.data!.id, accounts.data?.users ?? []);
  const checkedAccounts = selectableAdminAccounts(ownProfile.data!.id, Object.values(checked));
  const allChecked = eligible.length > 0 && eligible.every((user) => checked[user.id]);
  function openBulk(action: "ban" | "delete") {
    if (!checkedAccounts.length) return;
    open(action, checkedAccounts[0]!);
    setProgress(0);
    setCommand({ action, user: checkedAccounts[0]!, users: checkedAccounts });
  }
  const overview = accounts.data?.overview;
  const protectedAccount = detail.data?.user.admin || selected === ownProfile.data?.id;
  return (
    <div className="admin-workspace space-y-6">
      <header className="admin-hero">
        <div className="admin-hero-copy">
          <span className="admin-eyebrow">
            <ShieldCheck size={14} /> GESTÃO DA PLATAFORMA
          </span>
          <h1>Administração</h1>
          <p>Uma visão clara de quem faz parte da StudyMind.</p>
          <span className="admin-live">
            <i /> Atualização automática a cada 15s
          </span>
        </div>
        <Button
          variant="outline"
          className="admin-refresh"
          disabled={accounts.isFetching}
          onClick={() => qc.invalidateQueries({ queryKey })}
        >
          <RefreshCw className={`size-4 ${accounts.isFetching ? "animate-spin" : ""}`} />
          {accounts.isFetching ? "Atualizando…" : "Atualizar dados"}
        </Button>
      </header>
      <div className="admin-metrics">
        {[
          ["Contas", overview?.total, Users],
          ["Online agora", overview?.online, Radio],
          ["Banidas", overview?.banned, ShieldBan],
          ["E-mail pendente", overview?.unconfirmed, MailQuestion],
          ["Sessões de estudo", overview?.sessions, Timer],
          ["Materiais", overview?.materials, BookOpen],
        ].map(([label, value, Icon]) => {
          const MetricIcon = Icon as typeof Users;
          return (
            <div className="admin-metric" key={String(label)} data-metric={String(label)}>
              <MetricIcon size={19} />
              <span>{String(label)}</span>
              <strong>{value == null ? "—" : Number(value).toLocaleString("pt-BR")}</strong>
            </div>
          );
        })}
      </div>
      <div className="admin-tabs" role="group" aria-label="Área administrativa">
        <Button
          aria-pressed={tab === "accounts"}
          variant={tab === "accounts" ? "default" : "ghost"}
          onClick={() => setTab("accounts")}
        >
          <Users size={16} />
          Contas
        </Button>
        <Button
          aria-pressed={tab === "feedback"}
          variant={tab === "feedback" ? "default" : "ghost"}
          onClick={() => setTab("feedback")}
        >
          <MessageSquare size={16} />
          Feedback
        </Button>
        <Button
          aria-pressed={tab === "audit"}
          variant={tab === "audit" ? "default" : "ghost"}
          onClick={() => setTab("audit")}
        >
          <History size={16} />
          Auditoria
        </Button>
      </div>
      {tab === "accounts" ? (
        <Panel className="admin-directory">
          <div className="admin-section-heading">
            <div>
              <h2>
                Contas da plataforma <span>{accounts.data?.total ?? "—"}</span>
              </h2>
              <p>Encontre uma conta para consultar o perfil e gerenciar o acesso.</p>
            </div>
            <ShieldCheck size={20} aria-hidden />
          </div>
          <div className="admin-selection-tools">
            <label>
              <input
                type="checkbox"
                aria-label="Selecionar contas desta página"
                checked={allChecked}
                ref={(element) => {
                  if (element)
                    element.indeterminate =
                      !allChecked && eligible.some((user) => checked[user.id]);
                }}
                disabled={pending || !eligible.length}
                onChange={() =>
                  setChecked((previous) => {
                    const next = { ...previous };
                    for (const user of eligible) {
                      if (allChecked) delete next[user.id];
                      else next[user.id] = user;
                    }
                    return next;
                  })
                }
              />{" "}
              Selecionar página
            </label>
            <span>Administradores não podem ser selecionados.</span>
          </div>
          {checkedAccounts.length > 0 && (
            <div
              className="admin-bulk-bar"
              role="region"
              aria-label="Ações nas contas selecionadas"
            >
              <strong>{checkedAccounts.length} selecionada(s)</strong>
              <div>
                <Button variant="outline" disabled={pending} onClick={() => openBulk("ban")}>
                  <Ban size={15} /> Banir selecionadas
                </Button>
                <Button variant="destructive" disabled={pending} onClick={() => openBulk("delete")}>
                  <Trash2 size={15} /> Excluir selecionadas
                </Button>
                <Button variant="ghost" disabled={pending} onClick={() => setChecked({})}>
                  Limpar seleção
                </Button>
              </div>
            </div>
          )}
          <form
            className="admin-filters"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(searchText.trim());
              setPage(1);
            }}
          >
            <div className="admin-search">
              <Search size={17} />
              <Input
                aria-label="Buscar por nome ou e-mail"
                placeholder="Buscar nome ou e-mail…"
                value={searchText}
                maxLength={160}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            <select
              aria-label="Filtrar contas"
              className="admin-select"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as typeof filter);
                setPage(1);
              }}
            >
              <option value="all">Todas as contas</option>
              <option value="online">Online</option>
              <option value="banned">Banidas</option>
              <option value="unconfirmed">E-mail pendente</option>
            </select>
            <Button type="submit" variant="outline">
              Buscar
            </Button>
          </form>
          <p className="admin-hint">
            Online = atividade registrada nos últimos 90 segundos. Contas antigas podem não ter data
            de criação registrada.
          </p>
          {accounts.isPending ? (
            <p>
              <Spin />
              Carregando contas…
            </p>
          ) : accounts.error ? (
            <p role="alert" className="text-destructive">
              {accounts.error.message}
            </p>
          ) : (
            <>
              <div className="admin-table-wrap">
                <table className="admin-table admin-accounts-table">
                  <thead>
                    <tr>
                      <th>
                        <span className="sr-only">Selecionar</span>
                      </th>
                      <th>Conta</th>
                      <th>Status</th>
                      <th>Última atividade</th>
                      <th>Cadastro</th>
                      <th>
                        <span className="sr-only">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.data?.users.map((user) => (
                      <tr key={user.id} data-selected={Boolean(checked[user.id])}>
                        <td className="admin-check-cell">
                          <input
                            type="checkbox"
                            aria-label={`Selecionar ${user.email}`}
                            checked={Boolean(checked[user.id])}
                            disabled={pending || user.admin || user.id === ownProfile.data?.id}
                            onChange={(event) =>
                              setChecked((previous) => {
                                const next = { ...previous };
                                if (event.target.checked) next[user.id] = user;
                                else delete next[user.id];
                                return next;
                              })
                            }
                          />
                        </td>
                        <td data-label="Conta" className="admin-identity-cell">
                          <div className="admin-user">
                            <span>{user.name.slice(0, 2).toUpperCase()}</span>
                            <div>
                              <strong>
                                {user.name}
                                {user.admin && <ShieldCheck size={13} aria-label="Administrador" />}
                              </strong>
                              <small>{user.email}</small>
                            </div>
                          </div>
                        </td>
                        <td data-label="Status">
                          <Status user={user} />
                        </td>
                        <td data-label="Última atividade">{date(user.last_seen)}</td>
                        <td data-label="Cadastro">{date(user.created_at)}</td>
                        <td className="admin-manage-cell">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelected(user.id);
                              setDetailTab("profile");
                              setTable("subjects");
                              setRecordPage(1);
                            }}
                          >
                            <Eye size={14} />
                            Gerenciar
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {accounts.data?.total === 0 && (
                <p className="admin-empty">Nenhuma conta encontrada para este filtro.</p>
              )}
              <Pager page={page} total={accounts.data?.total || 0} size={20} onChange={setPage} />
            </>
          )}
        </Panel>
      ) : tab === "feedback" ? (
        <Panel>
          <h2 className="mb-2 font-semibold">Feedback dos estudantes</h2>
          <p className="admin-hint">Sugestões, opiniões e problemas enviados pela plataforma.</p>
          {feedback.isPending ? (
            <p>
              <Spin />
              Carregando mensagens…
            </p>
          ) : feedback.error ? (
            <p role="alert" className="text-destructive">
              {feedback.error.message}
            </p>
          ) : (
            <>
              <div className="admin-feedback">
                {feedback.data?.rows.map((item) => (
                  <article key={item.id}>
                    <header>
                      <div>
                        <strong>{item.name}</strong>
                        <p>{item.email}</p>
                      </div>
                      <span>{item.category}</span>
                    </header>
                    <p className="whitespace-pre-wrap break-words">{item.message}</p>
                    <footer>
                      <time>{date(item.created_at)}</time>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelected(item.user_id);
                          setDetailTab("profile");
                        }}
                      >
                        Ver conta
                      </Button>
                    </footer>
                  </article>
                ))}
              </div>
              {feedback.data?.total === 0 && (
                <p className="admin-empty">Nenhum feedback recebido.</p>
              )}
              <Pager
                page={feedbackPage}
                total={feedback.data?.total || 0}
                size={30}
                onChange={setFeedbackPage}
              />
            </>
          )}
        </Panel>
      ) : (
        <Panel>
          <h2 className="mb-2 font-semibold">Histórico administrativo</h2>
          <p className="admin-hint">
            Consultas individuais, exportações e alterações ficam registradas. IDs identificam quem
            realizou cada ação.
          </p>
          {audit.isPending ? (
            <p>
              <Spin />
              Carregando auditoria…
            </p>
          ) : audit.error ? (
            <p role="alert" className="text-destructive">
              {audit.error.message}
            </p>
          ) : (
            <>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Quando</th>
                      <th>Ação</th>
                      <th>Responsável / conta</th>
                      <th>Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {audit.data?.rows.map((entry) => (
                      <tr key={entry.id}>
                        <td data-label="Quando">{date(entry.created_at)}</td>
                        <td data-label="Ação">{entry.action}</td>
                        <td data-label="Responsável / conta">
                          <code>{entry.actor}</code>
                          <small className="block">→ {entry.target || "—"}</small>
                        </td>
                        <td data-label="Motivo">{entry.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {audit.data?.total === 0 && <p className="admin-empty">Nenhuma ação registrada.</p>}
              <Pager
                page={auditPage}
                total={audit.data?.total || 0}
                size={30}
                onChange={setAuditPage}
              />
            </>
          )}
        </Panel>
      )}
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(value) => {
          if (!value && !pending) setSelected(null);
        }}
      >
        <DialogContent className="admin-detail max-w-3xl">
          <DialogHeader>
            <DialogTitle>Gerenciar conta</DialogTitle>
            <DialogDescription>Perfil, dados de estudo e ações administrativas.</DialogDescription>
          </DialogHeader>
          {detail.isPending ? (
            <p>
              <Spin />
              Carregando…
            </p>
          ) : detail.error ? (
            <p role="alert" className="text-destructive">
              {detail.error.message}
            </p>
          ) : (
            detail.data && (
              <>
                <div className="admin-detail-heading">
                  <div>
                    <h3>{detail.data.profile.display_name || detail.data.user.name}</h3>
                    <p>{detail.data.user.email}</p>
                    <code>{detail.data.user.id}</code>
                  </div>
                  <Status user={detail.data.user} />
                </div>
                <div className="admin-tabs" role="group" aria-label="Dados da conta">
                  <Button
                    size="sm"
                    variant={detailTab === "profile" ? "default" : "ghost"}
                    onClick={() => setDetailTab("profile")}
                  >
                    Perfil e controles
                  </Button>
                  <Button
                    size="sm"
                    variant={detailTab === "data" ? "default" : "ghost"}
                    onClick={() => setDetailTab("data")}
                  >
                    Dados de estudo
                  </Button>
                </div>
                {detailTab === "profile" ? (
                  <>
                    <dl className="admin-profile">
                      <div>
                        <dt>Curso</dt>
                        <dd>{detail.data.profile.course || "Não informado"}</dd>
                      </div>
                      <div>
                        <dt>Objetivo</dt>
                        <dd>{detail.data.profile.objective || "Não informado"}</dd>
                      </div>
                      <div>
                        <dt>E-mail</dt>
                        <dd>
                          {detail.data.user.confirmed ? "Confirmado" : "Aguardando confirmação"}
                        </dd>
                      </div>
                      <div>
                        <dt>Bloqueada até</dt>
                        <dd>
                          {accountBanned(detail.data.user.banned_until)
                            ? date(detail.data.user.banned_until)
                            : "Sem bloqueio"}
                        </dd>
                      </div>
                    </dl>
                    <div className="admin-counts">
                      {TABLES.map((key) => (
                        <button
                          key={key}
                          onClick={() => {
                            setTable(key);
                            setRecordPage(1);
                            setDetailTab("data");
                          }}
                        >
                          <strong>{detail.data!.counts[key] || 0}</strong>
                          <span>{tableNames[key]}</span>
                        </button>
                      ))}
                    </div>
                    <AdminPlanEditor
                      key={detail.data.user.id}
                      id={detail.data.user.id}
                      disabled={false}
                    />
                    <div className="admin-actions">
                      <Button
                        variant="outline"
                        disabled={protectedAccount}
                        onClick={() => open("profile", detail.data!.user)}
                      >
                        <Pencil size={15} />
                        Editar perfil
                      </Button>
                      <Button variant="outline" onClick={() => open("export", detail.data!.user)}>
                        <Download size={15} />
                        Exportar dados
                      </Button>
                      <Button
                        variant="outline"
                        disabled={protectedAccount}
                        onClick={() => open("revoke", detail.data!.user)}
                      >
                        <LogOut size={15} />
                        Encerrar sessões
                      </Button>
                      {accountBanned(detail.data.user.banned_until) ? (
                        <Button
                          variant="outline"
                          disabled={protectedAccount}
                          onClick={() => open("unban", detail.data!.user)}
                        >
                          <Unlock size={15} />
                          Desbloquear
                        </Button>
                      ) : (
                        <Button
                          variant="destructive"
                          disabled={protectedAccount}
                          onClick={() => open("ban", detail.data!.user)}
                        >
                          <Ban size={15} />
                          Banir conta
                        </Button>
                      )}
                      <Button
                        variant="destructive"
                        disabled={protectedAccount}
                        onClick={() => open("delete", detail.data!.user)}
                      >
                        <Trash2 size={15} />
                        Excluir conta
                      </Button>
                    </div>
                    {protectedAccount && (
                      <p className="admin-hint">
                        Plano e créditos podem ser ajustados nesta conta. Alterações de perfil,
                        bloqueio e exclusão permanecem protegidos.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <Label htmlFor="admin-record-table">Tipo de registro</Label>
                    <select
                      id="admin-record-table"
                      className="admin-select"
                      value={table}
                      onChange={(e) => {
                        setTable(e.target.value as TableName);
                        setRecordPage(1);
                      }}
                    >
                      {TABLES.map((key) => (
                        <option key={key} value={key}>
                          {tableNames[key]} ({detail.data!.counts[key] || 0})
                        </option>
                      ))}
                    </select>
                    {records.isPending ? (
                      <p>
                        <Spin />
                        Carregando registros…
                      </p>
                    ) : records.error ? (
                      <p role="alert" className="text-destructive">
                        {records.error.message}
                      </p>
                    ) : (
                      <>
                        <div className="admin-records">
                          {records.data?.rows.map((row, index) => (
                            <details key={String(row["id"] || index)}>
                              <summary>
                                {String(
                                  row["name"] ||
                                    row["title"] ||
                                    row["front"] ||
                                    row["id"] ||
                                    `Registro ${index + 1}`,
                                ).slice(0, 120)}
                              </summary>
                              <pre>{JSON.stringify(row, null, 2)}</pre>
                              {table === "material_files" && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => downloadFile(row)}
                                >
                                  <Download size={14} />
                                  Baixar arquivo original
                                </Button>
                              )}
                            </details>
                          ))}
                        </div>
                        {records.data?.total === 0 && (
                          <p className="admin-empty">Nenhum registro nesta categoria.</p>
                        )}
                        <Pager
                          page={recordPage}
                          total={records.data?.total || 0}
                          size={25}
                          onChange={setRecordPage}
                        />
                      </>
                    )}
                  </>
                )}
              </>
            )
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(command)}
        onOpenChange={(value) => {
          if (!value && !pending) setCommand(null);
        }}
      >
        <DialogContent
          className="admin-command max-w-lg"
          aria-busy={pending}
          onEscapeKeyDown={(event) => {
            if (pending) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (pending) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {command?.users
                ? `${command.action === "ban" ? "Banir" : "Excluir"} ${command.users.length} conta(s)`
                : command
                  ? actionNames[command.action]
                  : "Confirmar ação"}
            </DialogTitle>
            <DialogDescription>
              {command?.users
                ? "Revise as contas selecionadas antes de confirmar."
                : command?.user.email}
              {command?.action === "delete"
                ? " · Exclusão permanente. Arquivos já apagados não podem ser recuperados."
                : command?.action === "export"
                  ? " · Exporta o perfil e os registros em JSON, sem incluir os arquivos binários."
                  : " · Esta operação ficará registrada na auditoria."}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={submit}>
            {command?.users && (
              <ul className="admin-bulk-targets" aria-label="Contas que serão afetadas">
                {command.users.map((user) => (
                  <li key={user.id}>
                    <strong>{user.name}</strong>
                    <span>{user.email}</span>
                  </li>
                ))}
              </ul>
            )}
            {pending && command?.users && (
              <p role="status">
                Processando {progress} de {command.users.length}. Aguarde a conclusão.
              </p>
            )}
            {command?.action === "ban" && (
              <div className="space-y-2">
                <Label htmlFor="ban-duration">Duração do banimento</Label>
                <select
                  id="ban-duration"
                  className="admin-select w-full"
                  value={days}
                  disabled={pending}
                  onChange={(e) => setDays(Number(e.target.value))}
                >
                  <option value={1}>1 dia</option>
                  <option value={7}>7 dias</option>
                  <option value={30}>30 dias</option>
                  <option value={36500}>Indeterminado (até desbloquear)</option>
                </select>
                <p className="admin-hint">
                  O acesso será bloqueado e as sessões atuais serão encerradas.
                </p>
              </div>
            )}
            {command?.action === "profile" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="admin-name">Nome</Label>
                  <Input
                    id="admin-name"
                    value={name}
                    maxLength={80}
                    required
                    disabled={pending}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="admin-objective">Objetivo</Label>
                  <Textarea
                    id="admin-objective"
                    value={objective}
                    maxLength={300}
                    disabled={pending}
                    onChange={(e) => setObjective(e.target.value)}
                  />
                </div>
              </>
            )}
            <div className="space-y-2">
              <Label htmlFor="admin-reason">Motivo da ação</Label>
              <Textarea
                id="admin-reason"
                value={reason}
                minLength={3}
                maxLength={500}
                required
                disabled={pending}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Descreva o motivo para o histórico administrativo"
              />
            </div>
            {command?.action === "delete" && (
              <div className="space-y-2">
                <Label htmlFor="admin-delete-confirm">Digite APAGAR para confirmar</Label>
                <Input
                  id="admin-delete-confirm"
                  value={confirmation}
                  disabled={pending}
                  autoComplete="off"
                  onChange={(e) => setConfirmation(e.target.value)}
                />
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setCommand(null)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant={
                  command?.action === "delete" || command?.action === "ban"
                    ? "destructive"
                    : "default"
                }
                disabled={
                  pending ||
                  reason.trim().length < 3 ||
                  (command?.action === "delete" && confirmation !== "APAGAR")
                }
              >
                {pending && <Spin />}
                {pending ? "Processando…" : "Confirmar ação"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
