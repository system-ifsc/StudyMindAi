import { availabilityError } from "@/lib/core/profile";
import { BackLink } from "@/components/navigation/BackLink";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Loader2, BookOpen, Target, Clock3, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { createRepo } from "@/lib/repo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Logo } from "@/components/brand/Logo";
import { AvailabilityEditor } from "@/components/app/AvailabilityEditor";
import { formatMinutes } from "@/lib/core/dates";
import { CourseSelect } from "@/components/app/CourseSelect";
import { NativeSelect } from "@/components/app/ui";
import {
  educationSchema,
  schoolSubjects,
  schoolSubjectRows,
  type Education,
} from "@/lib/core/education";
import { requireCourse } from "@/lib/core/courses";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({
    meta: [
      { title: "Primeiros passos — StudyMind AI" },
      { name: "description", content: "Configure objetivo, curso e horas de estudo." },
      { property: "og:title", content: "Primeiros passos — StudyMind AI" },
      { property: "og:description", content: "Configure objetivo, curso e horas de estudo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Onboarding,
});

function Onboarding() {
  const { user } = Route.useRouteContext();
  const repo = useMemo(() => createRepo(user.id), [user.id]);
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [course, setCourse] = useState("");
  const [level, setLevel] = useState<Education["level"]>("technical");
  const [year, setYear] = useState("");
  const [customCourse, setCustomCourse] = useState("");
  const [extras, setExtras] = useState("");
  const [objective, setObjective] = useState("");
  const [avail, setAvail] = useState([60, 60, 60, 60, 60, 0, 0]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    repo
      .getProfile()
      .then((p) => {
        if (!active) return;
        setName(p.display_name);
        setCourse(p.course);
        if (p.education) {
          setLevel(p.education.level);
          setYear(String(p.education.year));
          setCustomCourse(p.education.course_name);
          setExtras(p.education.extra_subjects.join(", "));
        }
        setObjective(p.objective);
        setAvail(p.availability);
      })
      .catch((err) => toast.error((err as Error).message))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [repo]);
  const total = avail.reduce((a, b) => a + b, 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const error = availabilityError(avail);
    if (error) toast.error(error);
    else await save();
  }
  async function save() {
    setBusy(true);
    try {
      // Garante que o perfil existe antes do UPDATE, inclusive se a leitura inicial falhou.
      await repo.getProfile();
      const education = educationSchema.parse({
        level,
        year: Number(year),
        course_name:
          level === "technical"
            ? course === "Outro curso"
              ? customCourse
              : course
            : level === "secondary"
              ? "Ensino médio"
              : "Ensino fundamental",
        extra_subjects: extras
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      for (const row of schoolSubjectRows(user.id, education)) {
        if (!(await repo.get("subjects", row.id))) await repo.insert("subjects", row);
      }
      await repo.updateProfile({
        display_name: name.trim(),
        course: level === "technical" ? requireCourse(course) : education.course_name,
        education,
        objective: objective.trim(),
        availability: avail,
        weekly_hours: Math.max(1, Math.round(total / 60)),
        onboarded: true,
      });
      toast.success("Perfil salvo");
      navigate({ to: "/app/$section", params: { section: "painel" } });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="plasma-page onboarding-start min-h-screen px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <Logo />
        <BackLink className="mt-4" />

        <h1 className="mt-3 text-3xl font-semibold sm:text-4xl">Vamos montar sua rotina</h1>

        <form
          onSubmit={submit}
          className="glass-panel mt-8 space-y-6 rounded-3xl border bg-card p-6 shadow-card sm:p-8"
        >
          <section className="space-y-4" aria-labelledby="onboarding-about">
            <h2 id="onboarding-about" className="onboarding-section-title">
              <span>
                <BookOpen aria-hidden className="size-4" />
              </span>{" "}
              01 · Seu ponto de partida
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ob-name">Como quer ser chamado?</Label>
                <Input
                  id="ob-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ob-level">O que você estuda?</Label>
                <NativeSelect
                  id="ob-level"
                  value={level}
                  required
                  onChange={(e) => {
                    setLevel(e.target.value as Education["level"]);
                    setYear("");
                    setCourse("");
                  }}
                >
                  <option value="technical">Curso técnico concomitante</option>
                  <option value="secondary">Ensino médio</option>
                  <option value="primary">Ensino fundamental</option>
                </NativeSelect>
              </div>
              {level === "technical" && (
                <div className="space-y-1.5">
                  <Label htmlFor="ob-course">Curso</Label>
                  <CourseSelect id="ob-course" value={course} onChange={setCourse} technicalOnly />
                  {course === "Outro curso" && (
                    <>
                      <Label htmlFor="ob-custom-course">Nome do curso</Label>
                      <Input
                        id="ob-custom-course"
                        value={customCourse}
                        onChange={(e) => setCustomCourse(e.target.value)}
                        required
                        maxLength={150}
                      />
                    </>
                  )}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="ob-year">
                  {level === "technical" ? "Semestre atual" : "Ano escolar"}
                </Label>
                <NativeSelect
                  id="ob-year"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Selecione
                  </option>
                  {Array.from(
                    { length: level === "primary" ? 9 : level === "secondary" ? 3 : 12 },
                    (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        {i + 1}º {level === "technical" ? "semestre" : "ano"}
                      </option>
                    ),
                  )}
                </NativeSelect>
              </div>
            </div>
            {level !== "technical" ? (
              <div className="space-y-2">
                <p className="text-sm">
                  Matérias da formação comum:{" "}
                  {schoolSubjects({
                    level,
                    year: Number(year) || 1,
                    course_name: "Escola",
                    extra_subjects: [],
                  }).join(", ")}
                  .
                </p>
                <Label htmlFor="ob-extras">
                  Outras matérias da sua escola (separe por vírgulas)
                </Label>
                <Input
                  id="ob-extras"
                  value={extras}
                  onChange={(e) => setExtras(e.target.value)}
                  placeholder="Ex.: Espanhol, Projeto de Vida, Ensino Religioso (se cursar)"
                />
                <p className="text-xs text-muted-foreground">
                  Confira a grade da sua escola e inclua as disciplinas específicas e optativas que
                  você cursa.
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Após o cadastro, confirme o PPC em Configurações. A plataforma exibirá somente as
                disciplinas do semestre informado.
              </p>
            )}
          </section>
          <section className="space-y-4" aria-labelledby="onboarding-goal">
            <h2 id="onboarding-goal" className="onboarding-section-title">
              <span>
                <Target aria-hidden className="size-4" />
              </span>{" "}
              02 · Aonde você quer chegar?
            </h2>
            <div className="space-y-1.5">
              <Label htmlFor="ob-obj">Objetivo principal (opcional)</Label>
              <Textarea
                id="ob-obj"
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                maxLength={300}
                placeholder="Ex.: Entender programação e me preparar para a próxima prova"
              />
            </div>
          </section>
          <section className="space-y-4" aria-labelledby="onboarding-time">
            <h2 id="onboarding-time" className="onboarding-section-title">
              <span>
                <Clock3 aria-hidden className="size-4" />
              </span>{" "}
              03 · Um tempo que funciona para você
            </h2>

            <AvailabilityEditor value={avail} onChange={setAvail} />
            <p className="text-sm text-muted-foreground">
              Total semanal: <strong className="text-foreground">{formatMinutes(total)}</strong>
            </p>
          </section>
          <div className="border-t pt-6">
            <Button
              type="submit"
              variant="hero"
              size="lg"
              className="w-full"
              disabled={busy || loading}
            >
              {(busy || loading) && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {loading ? "Carregando perfil…" : "Ir para o painel"}
              {!busy && !loading && <ArrowRight className="size-4" aria-hidden />}
            </Button>
          </div>
        </form>
      </div>
    </main>
  );
}
