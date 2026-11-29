// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
const reserve = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/usage.server", () => ({ reserveUsage: reserve }));
import {
  transcribeMedia,
  transcriptionConfigured,
  requestTimedTranscript,
} from "@/lib/ai/video.server";
import { readVideoLink } from "@/lib/ai/video-link.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("vídeos: processamento local e sem resultados fabricados", () => {
  it.each([
    [422, /Nenhuma fala/],
    [429, /ocupado/],
  ])("explica a falha HTTP %s do serviço sem inventar texto", async (status, message) => {
    vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "http://127.0.0.1:9000/v1/audio/transcriptions");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status })));
    await expect(
      requestTimedTranscript(new Uint8Array([1]), "aula.wav", new AbortController().signal),
    ).rejects.toThrow(message);
  });
  it("explica quando o serviço configurado está desligado", async () => {
    vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "http://127.0.0.1:9000/v1/audio/transcriptions");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(
      requestTimedTranscript(new Uint8Array([1]), "aula.wav", new AbortController().signal),
    ).rejects.toThrow(/não respondeu/);
  });
  it("não permite configurar um serviço remoto ou credenciais na URL de transcrição", () => {
    for (const url of [
      "https://paid.example/transcribe",
      "http://192.168.1.2/transcribe",
      "http://user:secret@localhost/transcribe",
      "file:///tmp/audio",
    ]) {
      vi.stubEnv("LOCAL_TRANSCRIPTION_URL", url);
      expect(transcriptionConfigured()).toBe(false);
    }
    vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "http://127.0.0.1:9000/v1/audio/transcriptions");
    expect(transcriptionConfigured()).toBe(true);
  });
  it("explica a alternativa quando não há transcritor", async () => {
    vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "");
    await expect(transcribeMedia({}, "owner", new AbortController().signal)).rejects.toThrow(
      /não está configurado/,
    );
    expect(reserve).not.toHaveBeenCalled();
  });
  it("preserva tempos retornados pelo serviço local e finaliza o uso", async () => {
    vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "http://127.0.0.1:9000/transcribe");
    const finalize = vi.fn();
    reserve.mockResolvedValue(finalize);
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response("WEBVTT\n\n00:00:02.000 --> 00:00:05.000\nConceito explicado."),
      );
    vi.stubGlobal("fetch", fetch);
    await expect(
      transcribeMedia(
        { action: "video_transcribe", name: "aula.mp3", base64: "YXVkaW8=" },
        "owner",
        new AbortController().signal,
      ),
    ).resolves.toEqual({ transcript: "[00:00:02] Conceito explicado.", timed: true });
    expect(fetch.mock.calls[0]![0]).toBe("http://127.0.0.1:9000/transcribe");
    expect(finalize).toHaveBeenCalledOnce();
  });
  it("recusa saída sem legendas e não inventa tempos", async () => {
    vi.stubEnv("LOCAL_TRANSCRIPTION_URL", "http://localhost:9000/transcribe");
    reserve.mockResolvedValue(vi.fn());
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Uma resposta sem tempos.")));
    await expect(
      transcribeMedia(
        { action: "video_transcribe", name: "aula.wav", base64: "YXVkaW8=" },
        "owner",
        new AbortController().signal,
      ),
    ).rejects.toThrow(/VTT\/SRT/);
  });
  it("bloqueia links de plataformas, hosts não autorizados e URLs locais antes da rede", async () => {
    vi.stubEnv("VIDEO_SOURCE_HOSTS", "approved.example");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const url of [
      "https://www.youtube.com/watch?v=example",
      "https://127.0.0.1/aula.vtt",
      "https://approved.example.evil.test/aula.mp4",
      "https://approved.example:444/aula.srt",
    ]) {
      await expect(
        readVideoLink({ action: "video_link", url }, "owner", new AbortController().signal),
      ).rejects.toThrow(/autorizado/);
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
  });
});
