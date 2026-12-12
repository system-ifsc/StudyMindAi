import { ProfilePhotoPicker } from "@/components/app/ProfilePhotoPicker";
import { CreditBalance } from "@/components/app/CreditBalance";
import { accountDeletionConfirmed } from "@/lib/core/account-deletion";
import { auth } from "@/lib/auth/client";
import { AcademicProfile } from "./AcademicProfile";
import { useTutorial } from "@/hooks/use-tutorial";
import { availabilityError } from "@/lib/core/profile";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, Upload, UserRound, GraduationCap, Database, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useProfile, useRepo, useSave } from "@/hooks/use-data";
import { PreferencesSettings } from "./Preferences";
import { PageHeader, Panel, Spin } from "@/components/app/ui";
import { AvailabilityEditor } from "@/components/app/AvailabilityEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  parseAnyBackup,
  verifyFullBackup,
  MAX_BACKUP_BYTES,
  type AnyBackup,
} from "@/lib/core/full-backup";
import { exportFullBackup } from "@/lib/repo/full-backup";
import { formatMinutes } from "@/lib/core/dates";
import type { Profile } from "@/lib/core/types";
import { selectedEducationCourse } from "@/lib/core/education";
import { requireCourse } from "@/lib/core/courses";

export function Settings() {
  const restartTutorial = useTutorial();
  const repo = useRepo(),
    qc = useQueryClient(),
    profile = useProfile();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [p, setP] = useState<Profile | null>(null);
  const [pending, setPending] = useState<AnyBackup | null>(null),
    [importing, setImporting] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  async function deleteAccount() {
    if (
      deleting ||
      !accountDeletionConfirmed(confirmation) ||
      repo.mode !== "real" ||
      !repo.deleteAccount
    )
      return;
    setDeleting(true);
    setDeleteError("");
    try {
      await repo.deleteAccount("APAGAR");
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Não foi possível apagar a conta. Tente novamente.",
      );
      setDeleting(false);
      return;
    }
    await qc.cancelQueries();
    qc.clear();
    try {
      await auth.signOut();
    } catch {
      // The server already revoked this account; always leave its cached UI.
    } finally {
      window.location.replace("/login?deleted=1");
    }
  }
  useEffect(() => {
    if (profile.data) setP(profile.data);
  }, [profile.data]);
  const save = useSave<Profile>(
    (r, x) =>
      r.updateProfile({
        avatar_url: x.avatar_url ?? null,
        display_name: x.display_name,
        course: requireCourse(x.course),
        objective: x.objective,
        availability: x.availability,
        weekly_hours: Math.max(1, Math.round(x.availability.reduce((a, b) => a + b, 0) / 60)),
      }),
    { invalidate: ["profile"], success: "Perfil salvo" },
  );

  async function exportJson() {
    setExporting(true);
    try {
      const b = await exportFullBackup(repo);
      const blob = new Blob([JSON.stringify(b)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), {
        href: url,
        download: `studymind-backup-${b.exported_at.slice(0, 10)}.json`,
      });
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Backup exportado");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  async function pickFile(f: File) {
    if (f.size > MAX_BACKUP_BYTES) {
      toast.error("Arquivo grande demais (máx. 64 MB).");
      return;
    }
    try {
      const r = parseAnyBackup(await f.text());
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      if (r.data.version === 2) await verifyFullBackup(r.data);
      setPending(r.data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler o backup.");
    } finally {
      if (file.current) file.current.value = "";
    }
  }
  async function confirmImport() {
    if (!pending) return;
    setImporting(true);
    try {
      await repo.importAll(pending);
      await qc.invalidateQueries({ queryKey: [repo.mode] });
      toast.success("Dados importados");
      setPending(null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setImporting(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (p && !photoBusy && !save.isPending) {
      const error = availabilityError(p.availability);
      if (error) toast.error(error);
      else save.mutate(p);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Configurações" />
      <PreferencesSettings
        sections={[
          {
            key: "credits",
            title: "Plano e créditos",
            detail: "Saldo mensal e consumo de IA",
            icon: <Database className="size-4" />,
            content: <CreditBalance />,
          },
          ...(!p?.education || p.education.level === "technical"
            ? [
                {
                  key: "academic",
                  title: "Personalização acadêmica",
                  detail: "Configure seu curso e a matriz curricular por PPC",
                  icon: <GraduationCap className="size-4" />,
                  content: <AcademicProfile />,
                },
              ]
            : []),
          {
            key: "profile",
            title: "Perfil e disponibilidade",
            detail: "Seus dados, objetivos e horários de estudo",
            icon: <UserRound className="size-4" />,
            content: p ? (
              <Panel>
                <form onSubmit={submit} className="space-y-4">
                  <ProfilePhotoPicker
                    value={p.avatar_url}
                    onChange={(avatar_url) => setP({ ...p, avatar_url })}
                    disabled={save.isPending}
                    onBusyChange={setPhotoBusy}
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="st-name">Nome</Label>
                      <Input
                        id="st-name"
                        value={p.display_name}
                        maxLength={80}
                        onChange={(e) => setP({ ...p, display_name: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="st-course">Curso</Label>
                      <Input id="st-course" value={selectedEducationCourse(p)} readOnly />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="st-obj">Objetivo</Label>
                    <Textarea
                      id="st-obj"
                      className="h-24 resize-none overflow-y-auto"
                      value={p.objective}
                      maxLength={300}
                      onChange={(e) => setP({ ...p, objective: e.target.value })}
                    />
                  </div>
                  <AvailabilityEditor
                    value={p.availability}
                    onChange={(availability) => setP({ ...p, availability })}
                  />
                  <p className="text-sm text-muted-foreground">
                    Total: {formatMinutes(p.availability.reduce((a, b) => a + b, 0))}/semana (vira a
                    meta semanal).
                  </p>
                  <Button type="submit" disabled={save.isPending || photoBusy}>
                    {save.isPending && <Spin />}Salvar
                  </Button>
                </form>
              </Panel>
            ) : (
              <Panel>
                <p className="text-sm text-muted-foreground">
                  {profile.isError ? "Não foi possível carregar o perfil." : "Carregando perfil…"}
                </p>
              </Panel>
            ),
          },
          {
            key: "tutorial",
            title: "Tutorial de boas-vindas",
            detail: "Conheça os recursos e refaça o passeio",
            icon: <GraduationCap className="size-4" />,
            content: (
              <Panel>
                <p className="mb-4 text-sm text-muted-foreground">
                  Conheça os principais recursos e veja onde encontrá-los.
                </p>
                <Button variant="outline" onClick={restartTutorial}>
                  Refazer tutorial
                </Button>
              </Panel>
            ),
          },
          ...(repo.mode === "real" && repo.deleteAccount
            ? [
                {
                  key: "delete-account",
                  title: "Apagar conta",
                  detail: "Exclua sua conta e os dados de estudo permanentemente",
                  icon: <Trash2 className="size-4 text-destructive" />,
                  content: (
                    <Panel>
                      <p className="mb-4 text-sm text-muted-foreground">
                        A exclusão remove seu perfil, materiais, conversas e histórico de estudos.
                        Você pode exportar um backup na seção Backup antes de continuar.
                      </p>
                      <Button
                        variant="destructive"
                        disabled={importing || exporting || save.isPending}
                        onClick={() => {
                          setConfirmation("");
                          setDeleteError("");
                          setDeleteOpen(true);
                        }}
                      >
                        <Trash2 className="size-4" aria-hidden />
                        Apagar minha conta
                      </Button>
                    </Panel>
                  ),
                },
              ]
            : []),
          {
            key: "backup",
            title: "Backup",
            detail: "Exporte ou importe seus dados de estudo",
            icon: <Database className="size-4" />,
            content: (
              <Panel>
                <p className="mb-4 text-sm text-muted-foreground">
                  Backup dos estudos, conversas, simulados e arquivos (até 64 MB). A importação
                  mantém os registros atuais e atualiza o perfil. Não inclui senhas ou acesso à
                  conta. Guarde em local privado.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={exportJson} disabled={exporting || importing}>
                    <Download className="size-4" aria-hidden />
                    Exportar
                  </Button>
                  <input
                    ref={file}
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    id="imp"
                    onChange={(e) => e.target.files?.[0] && pickFile(e.target.files[0])}
                  />
                  <Button
                    variant="outline"
                    onClick={() => file.current?.click()}
                    disabled={exporting || importing}
                  >
                    <Upload className="size-4" aria-hidden />
                    Importar
                  </Button>
                </div>
              </Panel>
            ),
          },
        ]}
      />
      <AlertDialog open={deleteOpen} onOpenChange={(open) => !deleting && setDeleteOpen(open)}>
        <AlertDialogContent aria-busy={deleting}>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar sua conta permanentemente?</AlertDialogTitle>
            <AlertDialogDescription>
              Seu acesso e os dados de estudo desta conta serão excluídos. Esta ação não pode ser
              desfeita. Backups que você exportou continuam nos seus dispositivos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void deleteAccount();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="delete-confirmation">Digite APAGAR para confirmar</Label>
              <Input
                id="delete-confirmation"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                disabled={deleting}
                autoComplete="off"
                spellCheck={false}
                aria-describedby={deleteError ? "delete-error" : undefined}
              />
              {deleteError && (
                <p id="delete-error" role="alert" className="text-sm text-destructive">
                  {deleteError}
                </p>
              )}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={deleting}>
                Manter minha conta
              </AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={deleting || !accountDeletionConfirmed(confirmation)}
                type="submit"
              >
                {deleting ? (
                  <>
                    <Spin />
                    Apagando…
                  </>
                ) : (
                  "Apagar conta definitivamente"
                )}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Adicionar dados do backup?</AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.version === 2
                ? `Backup completo: ${pending.records.study_conversations.length} conversas, ${pending.records.generated_question_sets.length} simulados e ${pending.files.length} arquivos originais, além dos dados de estudo.`
                : "Backup v1: serão recuperados os dados básicos de estudo."}{" "}
              Os registros serão adicionados com novos IDs; seu perfil será atualizado. Importar o
              mesmo arquivo novamente cria cópias. Guarde uma exportação atual antes de continuar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={importing}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmImport();
              }}
              disabled={importing}
            >
              {importing && <Spin />}Adicionar registros
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
