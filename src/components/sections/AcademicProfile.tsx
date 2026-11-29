import { educationAllowsCourse } from "@/lib/core/education";
import { academicSuggestions } from "@/lib/core/academic-import";
import { applyAcademicProfile } from "@/lib/repo/academic";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { auth } from "@/lib/auth/client";
import { useProfile, useRepo } from "@/hooks/use-data";
import {
  academicIdentitySchema,
  type AcademicDocument,
  type AcademicIdentity,
} from "@/lib/core/academic";
import { Panel } from "@/components/app/ui";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function AcademicProfile() {
  const profile = useProfile();
  if (!profile.data || (profile.data.education && profile.data.education.level !== "technical"))
    return null;
  return <AcademicProfileForm key={profile.data.id} />;
}

function AcademicProfileForm() {
  const profile = useProfile(),
    repo = useRepo(),
    qc = useQueryClient();
  const [identity, setIdentity] = useState<AcademicIdentity>(() => {
    const initial = profile.data?.academic?.identity ?? {
      institution: "",
      campus: "",
      course: "",
      modality: "",
      phase: 1,
    };
    return profile.data?.education
      ? {
          ...initial,
          course: profile.data.education.course_name,
          phase: profile.data.education.year,
          modality: "Concomitante",
        }
      : initial;
  });
  const [url, setUrl] = useState(""),
    [pdf, setPdf] = useState<File | null>(null),
    [documents, setDocuments] = useState<AcademicDocument[]>(() =>
      profile.data?.academic &&
      (!profile.data.education ||
        educationAllowsCourse(profile.data, profile.data.academic.identity.course))
        ? [profile.data.academic.document]
        : [],
    ),
    [catalog, setCatalog] = useState<AcademicDocument[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [sources, setSources] = useState<{ url: string; title: string }[]>([]);
  async function request(body: unknown, progress?: (stage: string) => void) {
    if (repo.mode === "demo") throw new Error("Pesquisa disponível apenas na conta real.");
    const { data } = await auth.getSession();
    if (!data.session) throw new Error("Entre novamente na sua conta.");
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(progress ? { Accept: "application/x-ndjson" } : {}),
        Authorization: `Bearer ${data.session.access_token}`,
      },
      body: JSON.stringify(body),
    });
    if (response.ok && response.headers.get("content-type")?.includes("application/x-ndjson")) {
      const reader = response.body!.getReader(),
        decoder = new TextDecoder();
      let pending = "",
        result: unknown;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        let end;
        while ((end = pending.indexOf("\n")) >= 0) {
          const line = pending.slice(0, end);
          pending = pending.slice(end + 1);
          if (!line) continue;
          const event = JSON.parse(line);
          if (event.type === "progress") progress?.(event.stage);
          if (event.type === "error") throw new Error(event.error);
          if (event.type === "result") result = event.result;
        }
      }
      if (!result) throw new Error("A pesquisa foi interrompida. Nenhum PPC foi aplicado.");
      return result as {
        documents: AcademicDocument[];
        sources?: { url: string; title: string }[];
        warnings?: string[];
        notice?: string;
        cached?: boolean;
      };
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Pesquisa indisponível.");
    return result;
  }
  async function search() {
    setBusy(true);
    setMessage("Preparando pesquisa acadêmica…");
    setDocuments([]);
    try {
      if (url && pdf) throw new Error("Informe um link ou envie um PDF por pesquisa.");
      const selected = academicIdentitySchema.parse(identity);
      let base64: string | undefined;
      if (pdf) {
        if (pdf.size > 8_000_000) throw new Error("PDF maior que 8 MB.");
        const bytes = new Uint8Array(await pdf.arrayBuffer());
        let binary = "";
        for (const b of bytes) binary += String.fromCharCode(b);
        base64 = btoa(binary);
      }
      const result = await request(
        {
          action: "academic_search",
          identity: selected,
          ...(url ? { url } : {}),
          ...(base64 ? { pdf: base64 } : {}),
        },
        setMessage,
      );
      setDocuments(
        result.documents.filter(
          (d: AcademicDocument) =>
            !profile.data?.education || educationAllowsCourse(profile.data, d.curriculum.course),
        ),
      );
      setSources(result.sources ?? []);
      setMessage(
        [
          result.cached ? "PPC recuperado do cache (validade de 30 dias)." : "",
          result.notice,
          ...(result.warnings ?? []),
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function apply(document: AcademicDocument) {
    setBusy(true);
    setMessage("Personalizando ambiente de estudos…");
    try {
      const academic = { identity: academicIdentitySchema.parse(identity), document };
      await applyAcademicProfile(repo, academic);
      await qc.invalidateQueries({ queryKey: [repo.mode] });
      setMessage(
        "Perfil acadêmico aplicado. Disciplinas e materiais disponíveis nas ferramentas de estudo; seu histórico foi preservado.",
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Personalização acadêmica por PPC">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Confira a matriz do PPC antes de importar. Prioridade: técnico concomitante, ensino médio
          e fundamental.
        </p>
        {profile.data?.academic && (
          <p className="text-sm">
            Atual: {profile.data.academic.identity.course} · {profile.data.academic.identity.campus}{" "}
            · fase {profile.data.academic.identity.phase}. Versão{" "}
            {profile.data.academic.document.curriculum.version}. Consulta:{" "}
            {profile.data.academic.document.checked_at.slice(0, 10)}.
          </p>
        )}
        <Button
          variant="outline"
          disabled={busy || repo.mode === "demo"}
          onClick={async () => {
            try {
              const r = await request({ action: "academic_catalog" });
              setCatalog(
                r.documents.filter(
                  (d: AcademicDocument) =>
                    !profile.data?.education ||
                    educationAllowsCourse(profile.data, d.curriculum.course),
                ),
              );
              setMessage("Sugestões carregadas dos PPCs já processados.");
            } catch (e) {
              setMessage((e as Error).message);
            }
          }}
        >
          Carregar sugestões disponíveis
        </Button>
        <Button
          variant="outline"
          disabled={busy || repo.mode === "demo" || identity.institution.trim().length < 2}
          onClick={async () => {
            setBusy(true);
            try {
              const result = await request({ action: "academic_discover", identity }, setMessage);
              setSources(result.sources ?? []);
              setMessage(
                result.sources?.length
                  ? "Fontes institucionais localizadas. Confira a correspondência ao curso antes de selecionar um link."
                  : "Nenhuma fonte correspondente foi confirmada. Informe o link oficial ou envie o PDF.",
              );
            } catch (e) {
              setMessage((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Pesquisar instituição fora do cache
        </Button>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["institution", "Instituição"],
              ["campus", "Câmpus"],
              ["course", "Curso (nome oficial)"],
              ["modality", "Modalidade"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="space-y-1 text-sm">
              {label}
              <Input
                readOnly={!!profile.data?.education && (key === "course" || key === "modality")}
                value={identity[key]}
                maxLength={200}
                list={`academic-${key}`}
                onChange={(e) => {
                  const order = ["institution", "campus", "course", "modality"] as const;
                  const next = { ...identity, [key]: e.target.value };
                  for (const child of order.slice(order.indexOf(key) + 1)) {
                    if (profile.data?.education && (child === "course" || child === "modality"))
                      continue;
                    next[child] = "";
                  }
                  setIdentity(next);
                  setDocuments([]);
                }}
              />
              <datalist id={`academic-${key}`}>
                {academicSuggestions(catalog, identity, key).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </label>
          ))}
          <label className="text-sm">
            Fase, semestre ou módulo
            <Input
              list="academic-phase"
              type="number"
              min={1}
              max={30}
              value={identity.phase}
              onChange={(e) => setIdentity({ ...identity, phase: Number(e.target.value) })}
            />
          </label>
          <datalist id="academic-phase">
            {academicSuggestions(catalog, identity, "phase").map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
          <label className="text-sm">
            Ano de ingresso (opcional)
            <Input
              type="number"
              min={1950}
              max={2200}
              value={identity.entry_year ?? ""}
              onChange={(e) =>
                setIdentity({
                  ...identity,
                  entry_year: e.target.value ? Number(e.target.value) : undefined,
                })
              }
            />
          </label>
        </div>
        <label className="block text-sm">
          Link oficial (opcional)
          <Input
            type="url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setDocuments([]);
            }}
          />
        </label>
        <label className="block text-sm">
          Ou envie o PDF (até 8 MB; origem não verificada)
          <input
            className="block max-w-full"
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => {
              setPdf(e.target.files?.[0] ?? null);
              setDocuments([]);
            }}
          />
        </label>
        <Button disabled={busy || repo.mode === "demo"} onClick={search}>
          {busy ? "Processando…" : "Pesquisar e analisar PPC"}
        </Button>
        <p role="status" aria-live="polite" className="text-sm">
          {message}
        </p>
        {!busy && documents.length === 0 && (
          <p className="text-sm text-muted-foreground">
            O PPC é opcional. Se o portal bloquear o acesso, abra a fonte no navegador e envie o PDF
            obtido por você, sem contornar a proteção. Você também pode{" "}
            <Link
              to={repo.mode === "demo" ? "/demo/$section" : "/app/$section"}
              params={{ section: "disciplinas" }}
              className="text-primary underline"
            >
              continuar com suas disciplinas e materiais
            </Link>
            . Seu histórico permanece disponível; nenhum conteúdo será apresentado como oficial sem
            um documento validado.
          </p>
        )}
        {sources.length > 0 && (
          <details>
            <summary>Fontes institucionais localizadas ({sources.length})</summary>
            <ul>
              {sources.map((source) => (
                <li key={source.url}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline"
                  >
                    {source.title}
                  </a>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setUrl(source.url);
                      setPdf(null);
                      setDocuments([]);
                    }}
                  >
                    Usar esta fonte
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
        {documents.map((d) => (
          <div key={d.id} className="space-y-2 rounded-xl border p-4">
            <p>
              {d.curriculum.course} · {d.curriculum.campus} · {d.curriculum.modality}
            </p>
            <p>
              Versão: {d.curriculum.version} · Vigência:{" "}
              {d.curriculum.effective_from ?? "não informada"} · Consulta:{" "}
              {d.checked_at.slice(0, 10)}
            </p>
            {d.source_url ? (
              <a
                className="text-primary underline"
                href={d.source_url}
                target="_blank"
                rel="noreferrer"
              >
                Conferir documento original
              </a>
            ) : (
              <p>PDF do estudante: autenticidade não verificada.</p>
            )}
            <ul className="list-disc pl-5">
              {d.curriculum.subjects
                .filter((s) => s.phase === identity.phase)
                .map((s) => (
                  <li key={s.code}>
                    {s.code} · {s.name} ·{" "}
                    {s.hours === null
                      ? `${s.hour_lessons ?? "?"} horas-aula (sem conversão)`
                      : `${s.hours} horas-relógio`}
                    <details>
                      <summary>Ementa e evidência extraída</summary>
                      <p>{s.syllabus}</p>
                      <blockquote>{s.evidence}</blockquote>
                    </details>
                  </li>
                ))}
            </ul>
            {!d.curriculum.effective_from && (
              <p className="text-sm text-warning">
                O início de vigência não foi identificado. Confira a aplicabilidade ao seu ano de
                ingresso no documento original.
              </p>
            )}
            <details>
              <summary>Revisar matriz de todas as fases</summary>
              <ul>
                {d.curriculum.subjects.map((s) => (
                  <li key={`${s.phase}-${s.code}`}>
                    Fase {s.phase} · {s.code} · {s.name} · {s.hours ?? "não informada"} h
                  </li>
                ))}
              </ul>
            </details>
            {!!d.curriculum.unassigned_components?.length && (
              <details>
                <summary>
                  Componentes sem fase ou carga horária explícita (
                  {d.curriculum.unassigned_components.length})
                </summary>
                {d.curriculum.unassigned_components.map((s) => (
                  <p key={s.code}>
                    {s.code} · {s.name} · carga horária não informada; não incluído no plano da
                    fase.
                  </p>
                ))}
              </details>
            )}
            <Button disabled={busy} onClick={() => apply(d)}>
              Conferi esta versão: aplicar fase {identity.phase}
            </Button>
          </div>
        ))}
      </div>
    </Panel>
  );
}
