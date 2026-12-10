import { claimAudio, observeAudio } from "@/lib/audio-focus";
import { useEffect, useRef, useState } from "react";
import { auth } from "@/lib/auth/client";
import { mergePodcastWav, podcastAudioSegments, PODCAST_AUDIO_VERSION } from "@/lib/core/podcast";

export function usePodcastAudio(
  episode: { id: string; content: string } | null,
  rate: number,
  kind: "podcast" | "flashcard" | "material" = "podcast",
) {
  const audioOwner = useRef({});
  const stopLatest = useRef(() => {});
  stopLatest.current = stop;
  useEffect(() => observeAudio(audioOwner.current, () => stopLatest.current()), []);
  const context = useRef<AudioContext | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const playbackRate = useRef(rate);
  playbackRate.current = rate;
  useEffect(() => {
    if (source.current) source.current.playbackRate.value = rate;
  }, [rate]);
  const controller = useRef<AbortController | null>(null);
  const cache = useRef(new Map<number, Uint8Array>());
  const pending = useRef(new Map<number, Promise<Uint8Array>>());
  const run = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const parts = podcastAudioSegments(episode?.content ?? "");
  function halt(abortPending = true) {
    run.current++;
    if (abortPending) {
      controller.current?.abort();
      pending.current.clear();
    }
    if (source.current) {
      source.current.onended = null;
      source.current.stop();
      source.current = null;
    }
    setPlaying(false);
    setPaused(false);
    setPreparing(false);
    setDownloading(false);
  }
  function stop() {
    halt();
    setPosition(0);
  }
  useEffect(() => {
    const buffers = cache.current;
    const requests = pending.current;
    const playbackRun = run;
    buffers.clear();
    requests.clear();
    setPosition(0);
    setError("");
    setPlaying(false);
    setPaused(false);
    setPreparing(false);
    setDownloading(false);
    setDownloadProgress(0);
    return () => {
      playbackRun.current++;
      controller.current?.abort();
      if (source.current) {
        source.current.onended = null;
        source.current.stop();
        source.current = null;
      }
      buffers.clear();
      requests.clear();
    };
  }, [episode?.id, episode?.content, kind]);
  useEffect(
    () => () => {
      void context.current?.close();
    },
    [],
  );
  function activate() {
    if (!context.current || context.current.state === "closed")
      context.current = new AudioContext();
    return context.current.resume();
  }
  async function load(part: number, signal: AbortSignal): Promise<Uint8Array> {
    const bytes = cache.current.get(part);
    if (bytes) return bytes;
    const previous = pending.current.get(part);
    if (previous) return previous;
    if (!episode) throw new Error("Selecione um episódio.");
    const work = (async () => {
      const session = (await auth.getSession()).data.session;
      if (!session) throw new Error("Entre novamente para ouvir seu podcast.");
      const response = await fetch("/api/assistant", {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(
          kind === "flashcard"
            ? {
                action: "flashcard_audio",
                flashcard_id: episode.id,
                part,
                audio_version: PODCAST_AUDIO_VERSION,
              }
            : {
                action: kind === "material" ? "material_audio" : "podcast_audio",
                material_id: episode.id,
                part,
                audio_version: PODCAST_AUDIO_VERSION,
              },
        ),
      });
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload.error || "Não foi possível carregar o áudio.");
      }
      const data = new Uint8Array(await response.arrayBuffer());
      signal.throwIfAborted();
      cache.current.set(part, data);
      return data;
    })();
    pending.current.set(part, work);
    try {
      return await work;
    } finally {
      if (pending.current.get(part) === work) pending.current.delete(part);
    }
  }
  async function seek(part: number) {
    if (!episode || part < 0 || part >= parts.length) return;
    claimAudio(audioOwner.current);
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    halt(false);
    await activate();
    const current = ++run.current;
    const abort =
      controller.current && !controller.current.signal.aborted
        ? controller.current
        : new AbortController();
    controller.current = abort;
    setError("");
    setPlaying(true);
    setPaused(false);
    setPosition(part);
    const play = async (index: number): Promise<void> => {
      if (current !== run.current) return;
      if (index >= parts.length) {
        setPlaying(false);
        setPreparing(false);
        setPosition(parts.length);
        return;
      }
      setPreparing(true);
      setPosition(index);
      try {
        const bytes = await load(index, abort.signal);
        if (current !== run.current) return;
        const buffer = await context.current!.decodeAudioData(new Uint8Array(bytes).buffer);
        if (current !== run.current) return;
        const next = context.current!.createBufferSource();
        source.current = next;
        next.buffer = buffer;
        next.playbackRate.value = playbackRate.current;
        next.connect(context.current!.destination);
        next.onended = () => {
          void play(index + 1);
        };
        next.start();
        setPreparing(false);
        if (index + 1 < parts.length) void load(index + 1, abort.signal).catch(() => {});
      } catch (e) {
        if (current !== run.current) return;
        setError((e as Error).message);
        setPlaying(false);
        setPreparing(false);
      }
    };
    await play(part);
  }
  async function toggle() {
    await activate();
    if (playing) {
      if (paused) {
        claimAudio(audioOwner.current);
        await context.current!.resume();
      } else await context.current!.suspend();
      setPaused(!paused);
      return;
    }
    await seek(position >= parts.length ? 0 : position);
  }
  async function download() {
    if (!episode || !parts.length) return null;
    halt(false);
    const current = ++run.current;
    const abort =
      controller.current && !controller.current.signal.aborted
        ? controller.current
        : new AbortController();
    controller.current = abort;
    setError("");
    setDownloading(true);
    setDownloadProgress(0);
    try {
      const files: Uint8Array[] = [];
      for (let index = 0; index < parts.length; index++) {
        files.push(await load(index, abort.signal));
        if (current !== run.current) return null;
        setDownloadProgress(index + 1);
      }
      return new Blob([mergePodcastWav(files)], { type: "audio/wav" });
    } catch (e) {
      if (current === run.current) setError((e as Error).message);
      return null;
    } finally {
      if (current === run.current) setDownloading(false);
    }
  }
  return {
    activate,
    toggle,
    seek,
    download,
    stop,
    playing,
    paused,
    preparing,
    position,
    error,
    downloading,
    downloadProgress,
  };
}
