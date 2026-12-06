import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePodcastAudio } from "@/hooks/use-podcast-audio";
import { podcastAudioSegments } from "@/lib/core/podcast";
vi.mock("@/lib/auth/client", () => ({
  auth: { getSession: async () => ({ data: { session: { access_token: "test-bearer" } } }) },
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function wav() {
  const bytes = new Uint8Array(48);
  const v = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) =>
    [...text].forEach((c, i) => (bytes[offset + i] = c.charCodeAt(0)));
  tag(0, "RIFF");
  tag(8, "WAVEfmt ");
  tag(36, "data");
  v.setUint32(4, 40, true);
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true);
  v.setUint32(28, 48000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  v.setUint32(40, 4, true);
  return bytes;
}
function setup(kind: "podcast" | "flashcard" = "podcast") {
  const contexts: { state: string }[] = [];
  const nodes: { playbackRate: { value: number } }[] = [];
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "suspended";
      destination = {};
      constructor() {
        contexts.push(this);
      }
      resume = async () => {
        this.state = "running";
      };
      suspend = async () => {
        this.state = "suspended";
      };
      close = async () => {
        this.state = "closed";
      };
      decodeAudioData = async () => ({});
      createBufferSource = () => {
        const node = {
          buffer: null,
          playbackRate: { value: 1 },
          onended: null,
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        nodes.push(node);
        return node;
      };
    },
  );
  const network = vi.fn(async (_url: string, _init: RequestInit) => new Response(wav()));
  vi.stubGlobal("fetch", network);
  const episode = {
    id: crypto.randomUUID(),
    content: "Tutor: Vamos estudar a estrutura de uma página HTML. ".repeat(60),
  };
  const hook = renderHook(({ speed }) => usePodcastAudio(episode, speed, kind), {
    initialProps: { speed: 1 },
  });
  return { ...hook, network, contexts, episode, nodes };
}
it("navega, pausa e baixa um WAV completo reutilizando os trechos já carregados", async () => {
  const { result, network, contexts, episode } = setup();
  await act(async () => {
    await result.current.seek(1);
  });
  expect(result.current.position).toBe(1);
  expect(result.current.playing).toBe(true);
  await act(async () => {
    await result.current.toggle();
  });
  expect(result.current.paused).toBe(true);
  expect(contexts[0]!.state).toBe("suspended");
  await act(async () => {
    await result.current.toggle();
  });
  expect(result.current.paused).toBe(false);
  let download: Blob | null = null;
  await act(async () => {
    download = await result.current.download();
  });
  expect(download).not.toBeNull();
  expect(result.current.downloading).toBe(false);
  expect(result.current.playing).toBe(false);
  expect((download as unknown as Blob).size).toBe(
    44 + 4 * podcastAudioSegments(episode.content).length,
  );
  expect(
    network.mock.calls.filter(
      (call) => JSON.parse((call as unknown as [string, RequestInit])[1].body as string).part === 1,
    ),
  ).toHaveLength(1);
  expect(result.current.downloadProgress).toBe(podcastAudioSegments(episode.content).length);
});
it("permite tentar novamente depois de uma falha de áudio", async () => {
  const { result, network } = setup();
  network.mockResolvedValueOnce(Response.json({ error: "Falha temporária" }, { status: 503 }));
  await act(async () => {
    await result.current.seek(0);
  });
  expect(result.current.error).toBe("Falha temporária");
  expect(result.current.playing).toBe(false);
  await act(async () => {
    await result.current.seek(0);
  });
  await waitFor(() => expect(result.current.playing).toBe(true));
  expect(result.current.error).toBe("");
  act(() => result.current.stop());
  expect(result.current.position).toBe(0);
  expect(result.current.playing).toBe(false);
});
it("cancela a preparação do download sem deixar o reprodutor travado", async () => {
  const { result, network } = setup();
  network.mockImplementationOnce(
    (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener(
          "abort",
          () => reject(new DOMException("Cancelado", "AbortError")),
          { once: true },
        );
      }),
  );
  let preparation: Promise<Blob | null> | undefined;
  act(() => {
    preparation = result.current.download();
  });
  await waitFor(() => expect(result.current.downloading).toBe(true));
  await waitFor(() => expect(network).toHaveBeenCalled());
  act(() => result.current.stop());
  await act(async () => {
    expect(await preparation).toBeNull();
  });
  expect(result.current.downloading).toBe(false);
  expect(result.current.error).toBe("");
  await act(async () => {
    await result.current.seek(0);
  });
  expect(result.current.playing).toBe(true);
});
it("aproveita a preparação em andamento quando o estudante avança rapidamente", async () => {
  const { result, network } = setup();
  let release: ((response: Response) => void) | undefined;
  let aborted = false;
  network.mockImplementation(async (_url, init) => {
    if (JSON.parse(init.body as string).part !== 1) return new Response(wav());
    return new Promise<Response>((resolve, reject) => {
      release = resolve;
      init.signal!.addEventListener(
        "abort",
        () => {
          aborted = true;
          reject(new DOMException("Cancelado", "AbortError"));
        },
        { once: true },
      );
    });
  });
  await act(async () => {
    await result.current.seek(0);
  });
  await waitFor(() => expect(release).toBeDefined());
  let next: Promise<void> | undefined;
  act(() => {
    next = result.current.seek(1);
  });
  await act(async () => {
    release!(new Response(wav()));
    await next;
  });
  expect(aborted).toBe(false);
  expect(result.current.position).toBe(1);
  expect(result.current.error).toBe("");
  expect(result.current.playing).toBe(true);
  expect(
    network.mock.calls.filter(([, init]) => JSON.parse(init.body as string).part === 1),
  ).toHaveLength(1);
});
it("ajusta a velocidade durante a reprodução sem reiniciar o episódio", async () => {
  const { result, nodes, rerender } = setup();
  await act(async () => {
    await result.current.seek(0);
  });
  expect(nodes[0]!.playbackRate.value).toBe(1);
  rerender({ speed: 1.5 });
  expect(nodes[0]!.playbackRate.value).toBe(1.5);
  expect(result.current.playing).toBe(true);
  expect(result.current.position).toBe(0);
});

it("reproduz a resposta do flashcard pelo endpoint autenticado sem depender de voz nativa", async () => {
  const { result, network, episode } = setup("flashcard");
  await act(async () => {
    await result.current.seek(0);
  });
  expect(result.current.playing).toBe(true);
  const [url, init] = network.mock.calls[0]!;
  expect(url).toBe("/api/assistant");
  expect(JSON.parse(init.body as string)).toEqual({
    action: "flashcard_audio",
    flashcard_id: episode.id,
    part: 0,
    audio_version: 4,
  });
  expect(init.headers).toMatchObject({ Authorization: "Bearer test-bearer" });
  await act(async () => {
    result.current.stop();
    await result.current.seek(0);
  });
  expect(
    network.mock.calls.filter((call) => JSON.parse(call[1].body as string).part === 0),
  ).toHaveLength(1);
});
