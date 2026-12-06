import { usePodcastAudio } from "@/hooks/use-podcast-audio";
import "./PodcastStudio.css";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Headphones,
  Sparkles,
  Play,
  Pause,
  RotateCcw,
  Check,
  Loader2,
  Bookmark,
  MessageSquareText,
  GraduationCap,
  SkipBack,
  SkipForward,
  Download,
  Search,
  ArrowRight,
  Printer,
  ChevronDown,
  Trash2,
  Files,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { visibleEducationMaterials } from "@/lib/core/education";
import { printMaterial } from "@/lib/print-material";
import { MarkdownContent, CopyText } from "@/components/app/MarkdownContent";
import { useStudyAI } from "@/hooks/use-study-ai";
import { useSave, useTable, useProfile, useRemove } from "@/hooks/use-data";
import { studyOutputSchema } from "@/lib/core/study-tools";
import type { Flashcard } from "@/lib/core/types";
import {
  podcastFormats,
  type PodcastFormat,
  podcastSegments,
  podcastAudioSegments,
  podcastStudyContext,
  currentPodcasts,
  podcastAcademicKey,
} from "@/lib/core/podcast";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";

type Episode = { id: string; name: string; content: string };
export function PodcastStudio() {
  const ai = useStudyAI();
  const materials = useTable("materials");
  const flashcards = useTable("flashcards");
  const profile = useProfile();
  const context = podcastStudyContext(profile.data);
  const [subjectName, setSubjectName] = useState("");
  const selectedSubject =
    context.subjects.find((s) => s.name === subjectName) ?? context.subjects[0];
  const suggestions = selectedSubject?.topics.length
    ? selectedSubject.topics.slice(0, 3)
    : selectedSubject
      ? [selectedSubject.name]
      : [];
  const episodes = currentPodcasts(materials.data ?? [], profile.data);

  const [sourceMode, setSourceMode] = useState<"topic" | "subject" | "materials" | "flashcards">(
    "topic",
  );
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [selectedCards, setSelectedCards] = useState<string[]>([]);
  const [flashcardPriority, setFlashcardPriority] = useState<"all" | "incorrect" | "key">("all");
  const [format, setFormat] = useState<PodcastFormat>("deep_dive");
  const [style, setStyle] = useState("didactic");
  const [language, setLanguage] = useState("pt-BR");
  const [focus, setFocus] = useState("");
  const sourceMaterials = visibleEducationMaterials(materials.data ?? [], profile.data).filter(
    (m) => m.folder !== "Podcasts" && m.content.trim(),
  );
  const cardCollections = useMemo(() => {
    const groups = new Map<string, Flashcard[]>();
    for (const card of flashcards.data ?? []) {
      const key = card.collection?.trim() || "Meus cartões";
      const group = groups.get(key) ?? [];
      group.push(card);
      groups.set(key, group);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [flashcards.data]);
  const [topic, setTopic] = useState("");
  const [workspace, setWorkspace] = useState<"create" | "listen" | "library">("create");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [duration, setDuration] = useState("3");
  const [level, setLevel] = useState<"simple" | "standard" | "advanced">("simple");
  const [episode, setEpisode] = useState<Episode | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);
  const [questionError, setQuestionError] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const remove = useRemove("materials");
  const [pendingDelete, setPendingDelete] = useState<Episode | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [librarySearch, setLibrarySearch] = useState("");
  const playerRef = useRef<HTMLElement | null>(null);
  const [supported, setSupported] = useState(false);
  const [preferDeviceVoice, setPreferDeviceVoice] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voice, setVoice] = useState("");
  const [rate, setRate] = useState("1");
  const nativeRate = useRef(rate);
  nativeRate.current = rate;
  const [devicePlaying, setPlaying] = useState(false);
  const [devicePaused, setPaused] = useState(false);
  const [devicePosition, setPosition] = useState(0);
  const speechRun = useRef(0);
  const generationRun = useRef(0);
  const cancelGeneration = useRef(ai.cancel);
  cancelGeneration.current = ai.cancel;
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const generatedAudio = usePodcastAudio(episode, Number(rate));
  const cloudAudio = Boolean(ai.podcastAudio) && !preferDeviceVoice;
  const playing = cloudAudio ? generatedAudio.playing : devicePlaying;
  const paused = cloudAudio ? generatedAudio.paused : devicePaused;
  const position = cloudAudio ? generatedAudio.position : devicePosition;
  const canListen = cloudAudio || supported;
  const chunks = (cloudAudio ? podcastAudioSegments : podcastSegments)(episode?.content ?? "");
  const save = useSave<Episode>(
    async (repo, row) => {
      if (!(await repo.get("materials", row.id)))
        await repo.insert("materials", {
          ...row,
          kind: "md",
          folder: "Podcasts",
          subject_id: null,
          academic_key: podcastAcademicKey(context.scope, row.id),
        });
    },
    { invalidate: ["materials"], success: "Podcast salvo" },
  );

  async function deleteEpisode() {
    if (!pendingDelete || remove.isPending) return;
    const target = pendingDelete;
    setDeleteError("");
    if (episode?.id === target.id) stop();
    try {
      await remove.mutateAsync(target.id);
      if (episode?.id === target.id) {
        generationRun.current += 1;
        cancelGeneration.current();
        setEpisode(null);
        setWorkspace("library");
        setSaved(false);
        setError("");
      }
      setPendingDelete(null);
    } catch (cause) {
      setDeleteError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível apagar o episódio. Tente novamente.",
      );
    }
  }

  function stop() {
    generatedAudio.stop();
    speechRun.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window)
      window.speechSynthesis.cancel();
    utterance.current = null;
    setPlaying(false);
    setPaused(false);
    setPosition(0);
  }
  useEffect(() => {
    speechRun.current += 1;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setPlaying(false);
    setPaused(false);
    setPosition(0);
    setWorkspace("create");
    setTopic("");
    setSelectedSources([]);
    setSelectedCards([]);
    setSubjectName("");
    setEpisode(null);
    setSaved(false);
    setError("");
    generationRun.current += 1;
    cancelGeneration.current();
  }, [context.scope]);
  useEffect(() => {
    if (!("speechSynthesis" in window && "SpeechSynthesisUtterance" in window)) return;
    const update = () => {
      const available = window.speechSynthesis.getVoices();
      setSupported(available.length > 0);
      setVoices(available.filter((v) => v.lang.toLowerCase().startsWith("pt")));
    };
    update();
    window.speechSynthesis.addEventListener("voiceschanged", update);
    return () => {
      speechRun.current += 1;
      window.speechSynthesis.removeEventListener("voiceschanged", update);
      window.speechSynthesis.cancel();
    };
  }, []);

  async function listen() {
    if (cloudAudio && episode) {
      setError("");
      try {
        await generatedAudio.activate();
        if (!saved) {
          await save.mutateAsync(episode);
          setSaved(true);
        }
        await generatedAudio.toggle();
      } catch (e) {
        setError((e as Error).message);
      }
      return;
    }
    listenDevice();
  }
  function listenDevice() {
    const nativeChunks = podcastSegments(episode?.content ?? "");
    if (!supported || !nativeChunks.length) return;
    if (playing) {
      if (paused) window.speechSynthesis.resume();
      else window.speechSynthesis.pause();
      setPaused(!paused);
      return;
    }
    window.speechSynthesis.cancel();
    const run = ++speechRun.current;
    setError("");
    setPlaying(true);
    setPaused(false);
    const speak = (index: number) => {
      if (run !== speechRun.current) return;
      const text = nativeChunks[index];
      if (!text) {
        setPlaying(false);
        setPosition(nativeChunks.length);
        return;
      }
      setPosition(index);
      const next = new SpeechSynthesisUtterance(text);
      utterance.current = next;
      next.lang = "pt-BR";
      next.rate = Number(nativeRate.current);
      const selected = voices.find((v) => v.voiceURI === voice);
      if (selected) next.voice = selected;
      next.onend = () => speak(index + 1);
      next.onerror = () => {
        if (run !== speechRun.current) return;
        setPlaying(false);
        setError("Não foi possível reproduzir. Tente outra voz ou reinicie a reprodução.");
      };
      window.speechSynthesis.speak(next);
    };
    speak(0);
  }
  async function askEpisode() {
    if (!episode || question.trim().length < 2 || ai.busy || asking) return;
    const target = episode;
    const run = generationRun.current;
    setQuestionError("");
    setAsking(true);
    try {
      if (playing && !paused) {
        if (cloudAudio) await generatedAudio.toggle();
        else {
          window.speechSynthesis.pause();
          setPaused(true);
        }
      }
      if (!saved) {
        await save.mutateAsync(target);
        setSaved(true);
      }
      const response = (await ai.request({
        action: "chat",
        material_id: target.id,
        mode: "teacher",
        level,
        messages: [
          {
            role: "user",
            content:
              "Responda à pergunta sobre o episódio fornecido. Apoie-se no roteiro e indique explicitamente quando ele não trouxer informação suficiente. Pergunta: " +
              question.trim(),
          },
        ],
      })) as { text?: string };
      if (run !== generationRun.current) return;
      if (!response.text?.trim()) throw new Error("Não foi possível responder. Tente novamente.");
      setAnswer(response.text);
    } catch (cause) {
      if (run === generationRun.current)
        setQuestionError(cause instanceof Error ? cause.message : "Não foi possível responder.");
    } finally {
      setAsking(false);
    }
  }
  useEffect(() => {
    setQuestion("");
    setAnswer("");
    setQuestionError("");
  }, [episode?.id]);

  async function generate() {
    if (
      !context.course ||
      (sourceMode === "materials"
        ? !selectedSources.length
        : sourceMode === "flashcards"
          ? !selectedCards.length
          : topic.trim().length < 2) ||
      ai.busy ||
      save.isPending
    )
      return;
    stop();
    setError("");
    const run = ++generationRun.current;
    try {
      const response = await ai.request({
        action: "generate",
        tool: "podcast",
        ...(sourceMode === "materials"
          ? {
              material_ids: selectedSources,
              ...(topic.trim().length >= 2 ? { topic: topic.trim() } : {}),
            }
          : sourceMode === "flashcards"
            ? { flashcard_ids: selectedCards, flashcard_priority: flashcardPriority }
            : { topic: topic.trim() }),
        podcast_format: format,
        podcast_focus: focus.trim(),
        ...(sourceMode === "subject" && selectedSubject
          ? { study_subject: selectedSubject.name }
          : {}),
        reading_minutes: Number(duration),
        difficulty: level,
        podcast_style: style,
        podcast_language: language,
      });
      if (run !== generationRun.current) return;
      const output = studyOutputSchema.parse((response as { output: unknown }).output);
      if (output.type !== "text")
        throw new Error("A IA não retornou um roteiro válido. Tente novamente.");
      const next = { id: crypto.randomUUID(), name: output.title, content: output.content };
      setEpisode(next);
      setWorkspace("listen");
      setSaved(false);
      try {
        await save.mutateAsync(next);
        if (run === generationRun.current) setSaved(true);
      } catch {
        if (run === generationRun.current)
          setError(
            "Seu episódio foi criado, mas não foi salvo. Use Salvar episódio para tentar novamente.",
          );
      }
    } catch (e) {
      if (run === generationRun.current) setError((e as Error).message);
    }
  }
  useEffect(() => {
    if (episode)
      playerRef.current?.scrollIntoView?.({
        block: "nearest",
        behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
          ? "auto"
          : "smooth",
      });
  }, [episode]);
  async function seekPart(part: number) {
    if (!episode) return;
    setError("");
    try {
      await generatedAudio.activate();
      if (!saved) {
        await save.mutateAsync(episode);
        setSaved(true);
      }
      await generatedAudio.seek(part);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function downloadAudio() {
    if (!episode) return;
    setError("");
    try {
      if (!saved) {
        await save.mutateAsync(episode);
        setSaved(true);
      }
      const blob = await generatedAudio.download();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${episode.name.replace(/[\\/:*?"<>|]/g, "-")}.wav`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className={`podcast-studio podcast-flashcard ${episode ? "has-episode" : ""}`}>
      <header className="podcast-intro fc-create-panel">
        <div className="podcast-intro-art" aria-hidden="true">
          <div>
            {[22, 40, 64, 46, 80, 58, 34, 68, 44, 24].map((height, index) => (
              <i key={index} style={{ height }} />
            ))}
          </div>
          <Headphones />
        </div>
        <Headphones className="fc-feature-icon" aria-hidden="true" />
        <h2>Aprenda ouvindo</h2>
        <p>Escolha um tema e transforme seus estudos em um podcast.</p>
        {context.course && (
          <p className="podcast-academic-context">
            {context.course}
            {context.phase
              ? ` · ${context.phase}º ${profile.data?.education?.level === "technical" || profile.data?.academic ? "semestre" : "ano"}`
              : ""}
          </p>
        )}
      </header>
      <div className="podcast-workspace">
        <div className="podcast-workspace-nav" role="group" aria-label="Espaço do podcast">
          <button
            type="button"
            aria-pressed={workspace === "create"}
            onClick={() => setWorkspace("create")}
          >
            <Sparkles aria-hidden /> Criar
          </button>
          <button
            type="button"
            aria-pressed={workspace === "listen"}
            disabled={!episode}
            onClick={() => setWorkspace("listen")}
          >
            <Headphones aria-hidden /> Ouvir
          </button>
          <button
            type="button"
            aria-pressed={workspace === "library"}
            onClick={() => setWorkspace("library")}
          >
            <Bookmark aria-hidden /> Biblioteca <span>{episodes.length}</span>
          </button>
        </div>
        {episode && workspace !== "listen" && (
          <button
            type="button"
            className="podcast-current-episode"
            onClick={() => setWorkspace("listen")}
          >
            <Headphones aria-hidden />
            <span>
              {episode.name}
              <small>{playing && !paused ? "Tocando agora" : "Voltar ao episódio"}</small>
            </span>
            <ArrowRight aria-hidden />
          </button>
        )}
        <div className="podcast-layout">
          <form
            className="podcast-form fc-create-panel"
            hidden={workspace !== "create"}
            onSubmit={(e) => {
              e.preventDefault();
              void generate();
            }}
          >
            <div className="podcast-form-heading">
              <h2 className="podcast-form-title">Crie seu episódio</h2>
              <p>Sobre o que você quer aprender hoje?</p>
            </div>
            <div
              className="podcast-source-tabs fc-tabs"
              role="group"
              aria-label="Como criar seu podcast"
            >
              <button
                type="button"
                className={`fc-tab ${sourceMode === "topic" ? "fc-tab-active" : ""}`}
                disabled={ai.busy}
                aria-pressed={sourceMode === "topic"}
                onClick={() => setSourceMode("topic")}
              >
                <MessageSquareText aria-hidden="true" /> Tema de estudo
              </button>
              <button
                type="button"
                className={`fc-tab ${sourceMode === "subject" ? "fc-tab-active" : ""}`}
                disabled={ai.busy}
                aria-pressed={sourceMode === "subject"}
                onClick={() => setSourceMode("subject")}
              >
                <GraduationCap aria-hidden="true" /> Minhas disciplinas
              </button>
              <button
                type="button"
                className={`fc-tab ${sourceMode === "materials" ? "fc-tab-active" : ""}`}
                disabled={ai.busy}
                aria-pressed={sourceMode === "materials"}
                onClick={() => setSourceMode("materials")}
              >
                <Files aria-hidden /> Minhas fontes
              </button>
              <button
                type="button"
                className={`fc-tab ${sourceMode === "flashcards" ? "fc-tab-active" : ""}`}
                disabled={ai.busy}
                aria-pressed={sourceMode === "flashcards"}
                onClick={() => setSourceMode("flashcards")}
              >
                <Bookmark aria-hidden /> Meus flashcards
              </button>
            </div>
            {sourceMode === "flashcards" && (
              <fieldset className="podcast-source-list" disabled={ai.busy}>
                <legend>Conjunto de flashcards</legend>
                <p className="podcast-small">
                  O roteiro usará somente os cartões escolhidos como fonte de conhecimento.
                </p>
                {!cardCollections.length && (
                  <p className="podcast-small">Crie um conjunto de flashcards para começar.</p>
                )}
                {cardCollections.map(([name, cards]) => (
                  <label key={name}>
                    <input
                      type="checkbox"
                      checked={cards.every((card) => selectedCards.includes(card.id))}
                      onChange={(event) =>
                        setSelectedCards((current) =>
                          event.target.checked
                            ? [...new Set([...current, ...cards.map((card) => card.id)])]
                            : current.filter((id) => !cards.some((card) => card.id === id)),
                        )
                      }
                    />
                    <span>
                      {name} ({cards.length})
                    </span>
                  </label>
                ))}
                <label htmlFor="podcast-card-priority">Priorizar</label>
                <select
                  id="podcast-card-priority"
                  value={flashcardPriority}
                  onChange={(event) =>
                    setFlashcardPriority(event.target.value as typeof flashcardPriority)
                  }
                  disabled={ai.busy}
                >
                  <option value="all">Todos os cartões</option>
                  <option value="incorrect">Cartões respondidos incorretamente</option>
                  <option value="key">Conceitos principais</option>
                </select>
                <p className="podcast-small" aria-live="polite">
                  {selectedCards.length} cartão(ões) selecionado(s)
                </p>
              </fieldset>
            )}
            {sourceMode === "materials" && (
              <fieldset className="podcast-source-list" disabled={ai.busy}>
                <legend>Selecione até 5 materiais</legend>
                <p className="podcast-small">
                  O episódio usará apenas as fontes selecionadas. Adicione PDFs, documentos e
                  anotações na aba Materiais.
                </p>
                {!sourceMaterials.length && (
                  <p className="podcast-small">
                    Nenhum material disponível. Adicione suas fontes em Materiais para começar.
                  </p>
                )}
                {sourceMaterials.map((material) => (
                  <label key={material.id}>
                    <input
                      type="checkbox"
                      checked={selectedSources.includes(material.id)}
                      disabled={
                        !selectedSources.includes(material.id) && selectedSources.length >= 5
                      }
                      onChange={(event) =>
                        setSelectedSources((current) =>
                          event.target.checked
                            ? [...current, material.id]
                            : current.filter((id) => id !== material.id),
                        )
                      }
                    />
                    <span>{material.name}</span>
                  </label>
                ))}
                <p className="podcast-small" aria-live="polite">
                  {selectedSources.length} de 5 fontes selecionadas
                </p>
              </fieldset>
            )}
            {sourceMode === "subject" && !!context.subjects.length && (
              <div className="podcast-subject">
                <Label htmlFor="podcast-subject">Disciplina</Label>
                <select
                  id="podcast-subject"
                  value={selectedSubject?.name ?? ""}
                  disabled={ai.busy}
                  onChange={(e) => {
                    setSubjectName(e.target.value);
                    setTopic("");
                  }}
                >
                  {context.subjects.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {!context.course && (
              <p role="status" className="podcast-notice">
                Escolha seu curso e período no perfil para personalizar seus podcasts.
              </p>
            )}
            {sourceMode === "subject" && !!context.course && !context.subjects.length && (
              <p className="podcast-small">Grade indisponível. Digite um tema do seu curso.</p>
            )}
            <div className="podcast-composer">
              <Label htmlFor="podcast-topic">
                {sourceMode === "materials" || sourceMode === "flashcards"
                  ? "Tema do episódio (opcional)"
                  : "Tema do episódio"}
              </Label>
              <Textarea
                id="podcast-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={
                  sourceMode === "subject" && selectedSubject
                    ? `O que você quer entender em ${selectedSubject.name}?`
                    : "Escreva o assunto que você quer aprender ou revisar."
                }
                maxLength={1000}
                disabled={ai.busy}
              />
              <div className="podcast-composer-footer">
                <span className="podcast-language">
                  Português <span aria-hidden="true">·</span>{" "}
                  {format === "brief" ? "Apresentador" : "Apresentador + Tutor"}
                </span>
                <button
                  type="button"
                  className="podcast-settings-toggle"
                  aria-expanded={settingsOpen}
                  aria-controls="podcast-settings"
                  onClick={() => setSettingsOpen((open) => !open)}
                >
                  Ajustar duração e nível <ChevronDown aria-hidden />
                </button>
              </div>
              <p className="podcast-small" aria-live="polite">
                {podcastFormats[format].label} · {duration} min ·{" "}
                {level === "simple"
                  ? "Começando agora"
                  : level === "standard"
                    ? "Já conheço um pouco"
                    : "Quero aprofundar"}
              </p>
              {settingsOpen && (
                <div
                  id="podcast-settings"
                  role="region"
                  aria-label="Duração e nível"
                  className="podcast-options"
                >
                  <fieldset className="podcast-format-picker" disabled={ai.busy}>
                    <legend>Formato do episódio</legend>
                    <div>
                      {Object.entries(podcastFormats).map(([key, option]) => (
                        <label key={key} className={format === key ? "is-selected" : ""}>
                          <input
                            type="radio"
                            name="podcast-format"
                            value={key}
                            checked={format === key}
                            onChange={() => {
                              setFormat(key as PodcastFormat);
                              if (key === "brief") setDuration("1");
                              else if (Number(duration) < 3) setDuration("3");
                            }}
                          />
                          <span>
                            {option.label}
                            <small>{option.description}</small>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <Label htmlFor="podcast-focus">
                    O que os apresentadores devem destacar? (opcional)
                  </Label>
                  <Textarea
                    id="podcast-focus"
                    value={focus}
                    onChange={(event) => setFocus(event.target.value)}
                    maxLength={1000}
                    disabled={ai.busy}
                    placeholder="Ex.: explique os exemplos e compare os conceitos mais difíceis."
                  />
                  <div>
                    <Label htmlFor="podcast-duration">Duração aproximada</Label>
                    <select
                      id="podcast-duration"
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                      disabled={ai.busy}
                    >
                      {format === "brief" ? (
                        <>
                          <option value="1">1 minuto · essencial</option>
                          <option value="2">2 minutos · breve</option>
                        </>
                      ) : (
                        <>
                          <option value="3">3 minutos · rápido</option>
                          <option value="5">5 minutos · completo</option>
                          <option value="8">8 minutos · aprofundado</option>
                          <option value="10">10 minutos · completo</option>
                          <option value="20">20 minutos · aprofundado</option>
                          <option value="30">30 minutos · aprofundado</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="podcast-level">Nível da explicação</Label>
                    <select
                      id="podcast-level"
                      value={level}
                      onChange={(e) => setLevel(e.target.value as typeof level)}
                      disabled={ai.busy}
                    >
                      <option value="simple">Começando agora</option>
                      <option value="standard">Já conheço um pouco</option>
                      <option value="advanced">Quero aprofundar</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="podcast-style">Estilo</Label>
                    <select
                      id="podcast-style"
                      value={style}
                      onChange={(e) => setStyle(e.target.value)}
                      disabled={ai.busy}
                    >
                      <option value="casual">Descontraído</option>
                      <option value="academic">Acadêmico</option>
                      <option value="didactic">Didático</option>
                      <option value="dynamic">Dinâmico</option>
                      <option value="narrative">Narrativo</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="podcast-language">Idioma</Label>
                    <select
                      id="podcast-language"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      disabled={ai.busy}
                    >
                      <option value="pt-BR">Português brasileiro</option>
                      <option value="en">Inglês</option>
                      <option value="es">Espanhol</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
            {suggestions.length > 0 && (
              <div className="podcast-example-topics">
                <p>Sugestões para você</p>
                <div className="podcast-suggestions">
                  {suggestions.map((name) => (
                    <button
                      type="button"
                      key={name}
                      disabled={ai.busy}
                      onClick={() => setTopic(name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {ai.status !== "ready" && (
              <p role="status" className="podcast-notice">
                {ai.status === "checking"
                  ? "Verificando a IA…"
                  : ai.demo
                    ? "Entre na sua conta para criar podcasts."
                    : "A IA está indisponível. Tente novamente mais tarde."}
              </p>
            )}
            <Button
              type="submit"
              className="podcast-generate fc-create-button"
              disabled={
                !context.course ||
                profile.isLoading ||
                ai.status !== "ready" ||
                ai.busy ||
                save.isPending ||
                (sourceMode === "materials"
                  ? !selectedSources.length
                  : sourceMode === "flashcards"
                    ? !selectedCards.length
                    : topic.trim().length < 2)
              }
            >
              {ai.busy ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <Sparkles aria-hidden />
              )}
              {ai.busy
                ? "Criando seu episódio…"
                : episode
                  ? "Gerar novo episódio"
                  : "Criar meu podcast"}
            </Button>
            {ai.busy && (
              <Button type="button" variant="outline" onClick={ai.cancel}>
                Cancelar geração
              </Button>
            )}
          </form>
          {episode && (
            <section
              hidden={workspace !== "listen"}
              ref={playerRef}
              className="podcast-player"
              aria-label="Reprodutor do podcast"
            >
              <div className="podcast-player-topline">
                <span>
                  <Headphones aria-hidden /> SEU EPISÓDIO
                </span>
                {saved && (
                  <span>
                    <Check aria-hidden /> Salvo
                  </span>
                )}
              </div>
              <div
                className={`podcast-cover ${playing && !paused && !generatedAudio.preparing ? "is-playing" : ""}`}
                aria-hidden="true"
              >
                <div className="podcast-bars">
                  {[30, 55, 80, 45, 95, 65, 35, 75, 50, 90, 40, 60].map((height, i) => (
                    <i key={i} style={{ height, animationDelay: `${i * -0.13}s` }} />
                  ))}
                </div>
                <Headphones />
              </div>
              <h3 className="podcast-episode-title">
                {episode?.name ?? "Um tema. Uma boa conversa."}
              </h3>
              <div className="podcast-playback-caption">
                <span>
                  {generatedAudio.preparing
                    ? "Preparando sua próxima fala…"
                    : playing && !paused
                      ? "Você está ouvindo"
                      : position >= chunks.length
                        ? "Episódio concluído"
                        : "Ouça no seu ritmo"}
                </span>
                <span>
                  Trecho {Math.min(position + 1, chunks.length)} de {chunks.length}
                </span>
              </div>
              <progress
                aria-label="Progresso da reprodução"
                max={chunks.length || 1}
                value={position}
              />
              <div className="podcast-controls">
                {cloudAudio && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Trecho anterior"
                    title="Trecho anterior"
                    disabled={position <= 0 || generatedAudio.downloading || ai.busy}
                    onClick={() => void seekPart(position - 1)}
                  >
                    <SkipBack aria-hidden />
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Reiniciar podcast"
                  disabled={!episode || !canListen || generatedAudio.downloading || ai.busy}
                  onClick={() => (cloudAudio ? void seekPart(0) : stop())}
                >
                  <RotateCcw aria-hidden />
                </Button>
                <Button
                  className="podcast-play"
                  aria-label={playing && !paused ? "Pausar podcast" : "Ouvir podcast"}
                  disabled={
                    !episode ||
                    !canListen ||
                    ai.busy ||
                    save.isPending ||
                    generatedAudio.downloading
                  }
                  onClick={listen}
                >
                  {playing && !paused ? <Pause aria-hidden /> : <Play aria-hidden />}
                </Button>
                {cloudAudio && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Próximo trecho"
                    title="Próximo trecho"
                    disabled={
                      position >= chunks.length - 1 || generatedAudio.downloading || ai.busy
                    }
                    onClick={() => void seekPart(position + 1)}
                  >
                    <SkipForward aria-hidden />
                  </Button>
                )}
                <select
                  aria-label="Velocidade de reprodução"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                >
                  <option value="0.8">0,8×</option>
                  <option value="1">1×</option>
                  <option value="1.25">1,25×</option>
                  <option value="1.5">1,5×</option>
                </select>
              </div>
              {!cloudAudio && voices.length > 0 && (
                <div className="podcast-voice">
                  <Label htmlFor="podcast-voice">Voz da narração</Label>
                  <select
                    id="podcast-voice"
                    value={voice}
                    onChange={(e) => setVoice(e.target.value)}
                    disabled={playing}
                  >
                    <option value="">Português · padrão do dispositivo</option>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <p className="podcast-small">
                {cloudAudio
                  ? generatedAudio.preparing
                    ? "Preparando o áudio do episódio…"
                    : "Áudio gerado por IA em português."
                  : supported
                    ? "Narração com a voz do dispositivo."
                    : "Narração indisponível. Leia o roteiro abaixo."}
              </p>
              {cloudAudio && supported && (generatedAudio.error || error) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    generatedAudio.stop();
                    setPreferDeviceVoice(true);
                    setError("");
                    listenDevice();
                  }}
                >
                  Ouvir com voz do dispositivo
                </Button>
              )}
              {preferDeviceVoice && ai.podcastAudio && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    stop();
                    setPreferDeviceVoice(false);
                    setError("");
                  }}
                >
                  Voltar ao áudio IA
                </Button>
              )}
              {cloudAudio && (
                <div className="podcast-download">
                  <Button
                    variant="outline"
                    disabled={generatedAudio.downloading || ai.busy || save.isPending}
                    onClick={() => void downloadAudio()}
                  >
                    {generatedAudio.downloading ? (
                      <Loader2 className="animate-spin" aria-hidden />
                    ) : (
                      <Download aria-hidden />
                    )}
                    {generatedAudio.downloading
                      ? `Preparando ${generatedAudio.downloadProgress}/${chunks.length} trechos…`
                      : "Baixar áudio completo"}
                  </Button>
                  {generatedAudio.downloading && (
                    <Button variant="ghost" onClick={generatedAudio.stop}>
                      Cancelar download
                    </Button>
                  )}
                </div>
              )}
              {episode && (
                <Button
                  variant="outline"
                  disabled={saved || save.isPending}
                  onClick={async () => {
                    try {
                      await save.mutateAsync(episode);
                      setSaved(true);
                      setError("");
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  {saved ? <Check aria-hidden /> : <Bookmark aria-hidden />}
                  {saved ? "Salvo na biblioteca" : save.isPending ? "Salvando…" : "Salvar episódio"}
                </Button>
              )}
            </section>
          )}
        </div>
        {(error || ai.error || (cloudAudio && generatedAudio.error)) && (
          <p role="alert" className="podcast-error">
            {error || ai.error || (cloudAudio && generatedAudio.error)}
          </p>
        )}
        {episode && cloudAudio && (
          <details hidden={workspace !== "listen"} className="podcast-chapters">
            <summary>
              Acompanhar e navegar pelos trechos{" "}
              <span>
                {chunks.length} {chunks.length === 1 ? "trecho" : "trechos"}{" "}
                <ChevronDown aria-hidden />
              </span>
            </summary>
            <div>
              {chunks.map((text, index) => (
                <button
                  type="button"
                  key={index}
                  aria-current={position === index ? "step" : undefined}
                  disabled={generatedAudio.downloading || ai.busy}
                  onClick={() => void seekPart(index)}
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <p>
                    {text.slice(0, 145)}
                    {text.length > 145 ? "…" : ""}
                  </p>
                  <Play aria-hidden />
                </button>
              ))}
            </div>
          </details>
        )}
        {episode && (
          <section
            hidden={workspace !== "listen"}
            className="podcast-questions"
            aria-label="Converse sobre o episódio"
          >
            <h3>Ficou com alguma dúvida?</h3>
            <p className="podcast-small">
              Pergunte por texto sobre este roteiro. A reprodução será pausada; use Ouvir podcast
              para continuar.
            </p>
            <Label htmlFor="podcast-question">Sua pergunta</Label>
            <Textarea
              id="podcast-question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={2000}
              disabled={ai.busy}
              placeholder="Pode explicar esse conceito com outro exemplo?"
            />
            <Button
              type="button"
              onClick={() => void askEpisode()}
              disabled={ai.status !== "ready" || ai.busy || asking || question.trim().length < 2}
            >
              {asking ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <MessageSquareText aria-hidden />
              )}{" "}
              {asking ? "Respondendo…" : "Perguntar sobre o episódio"}
            </Button>
            {questionError && (
              <p role="alert" className="text-sm text-destructive">
                {questionError}
              </p>
            )}
            {answer && (
              <div className="podcast-answer" aria-live="polite">
                <MarkdownContent content={answer} />
              </div>
            )}
          </section>
        )}
        {episode && (
          <details hidden={workspace !== "listen"} className="podcast-script">
            <summary>Ver roteiro</summary>
            <div className="podcast-script-actions">
              <CopyText text={episode.content} />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  try {
                    printMaterial(episode.name, episode.content);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <Printer aria-hidden /> Imprimir / PDF
              </Button>
            </div>
            <MarkdownContent content={episode.content} />
          </details>
        )}
        {!!episodes.length && (
          <section hidden={workspace !== "library"} className="podcast-library">
            <div className="podcast-library-heading">
              <div>
                <h3>Seus episódios salvos</h3>
                <p>Sua próxima revisão já está aqui.</p>
              </div>
              <span>
                {episodes.length} {episodes.length === 1 ? "episódio" : "episódios"}
              </span>
            </div>
            <div className="podcast-library-search">
              <Search aria-hidden />
              <Input
                aria-label="Buscar episódios"
                placeholder="Buscar na sua biblioteca"
                value={librarySearch}
                onChange={(event) => setLibrarySearch(event.target.value)}
              />
            </div>
            {!episodes.some((m) =>
              m.name.toLocaleLowerCase("pt-BR").includes(librarySearch.toLocaleLowerCase("pt-BR")),
            ) && <p className="podcast-small">Nenhum episódio encontrado. Tente outro nome.</p>}
            <div>
              {episodes
                .filter((m) =>
                  m.name
                    .toLocaleLowerCase("pt-BR")
                    .includes(librarySearch.toLocaleLowerCase("pt-BR")),
                )
                .map((m) => (
                  <div className="podcast-library-row" key={m.id}>
                    <button
                      className="podcast-library-open"
                      aria-current={episode?.id === m.id ? "true" : undefined}
                      disabled={ai.busy || save.isPending || remove.isPending}
                      onClick={() => {
                        stop();
                        setError("");
                        generationRun.current += 1;
                        cancelGeneration.current();
                        setEpisode({ id: m.id, name: m.name, content: m.content });
                        setWorkspace("listen");
                        setSaved(true);
                      }}
                    >
                      <Headphones aria-hidden />
                      <span>
                        {m.name}
                        <small>Abrir episódio</small>
                      </span>
                      <ArrowRight aria-hidden />
                    </button>
                    <Button
                      className="podcast-library-delete"
                      variant="ghost"
                      size="icon"
                      aria-label={`Apagar episódio: ${m.name}`}
                      title="Apagar episódio"
                      disabled={save.isPending || remove.isPending}
                      onClick={() => {
                        setDeleteError("");
                        setPendingDelete({ id: m.id, name: m.name, content: m.content });
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                ))}
            </div>
          </section>
        )}
        {workspace === "library" && !episodes.length && (
          <div className="podcast-empty-library">
            <Bookmark aria-hidden />
            <h3>Sua biblioteca começa aqui</h3>
            <p>Os podcasts criados ficam salvos neste espaço.</p>
            <Button onClick={() => setWorkspace("create")}>Criar meu primeiro episódio</Button>
          </div>
        )}
      </div>
      <AlertDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar episódio?</AlertDialogTitle>
            <AlertDialogDescription>
              O episódio “{pendingDelete?.name}” e seus arquivos de áudio serão apagados da sua
              biblioteca. Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancelar</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => void deleteEpisode()}
            >
              {remove.isPending ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden /> Apagando…
                </>
              ) : (
                "Apagar episódio"
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
