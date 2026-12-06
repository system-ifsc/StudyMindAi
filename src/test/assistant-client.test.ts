import { expect, it } from "vitest";
import { readAssistantReply } from "@/lib/assistant-client";
const stream = (events: string) =>
  new Response(events, { headers: { "content-type": "application/x-ndjson" } });
it("aceita o último evento sem quebra de linha e não confunde deltas com conclusão", async () => {
  const parts: string[] = [];
  const result = await readAssistantReply(
    stream('{"type":"delta","text":"Olá"}\n{"type":"result","text":"Olá","sources":[]}'),
    (text) => parts.push(text),
  );
  expect(parts).toEqual(["Olá"]);
  expect(result.text).toBe("Olá");
  await expect(
    readAssistantReply(stream('{"type":"delta","text":"Parcial"}\n'), () => {}),
  ).rejects.toThrow("interrompida");
});
it("limita respostas e propaga erros sem salvar uma resposta incompleta", async () => {
  await expect(
    readAssistantReply(
      stream(JSON.stringify({ type: "delta", text: "x".repeat(256001) })),
      () => {},
    ),
  ).rejects.toThrow("limite seguro");
  await expect(
    readAssistantReply(stream('{"type":"error","error":"Cota indisponível"}'), () => {}),
  ).rejects.toThrow("Cota indisponível");
});

it("explica uma queda de conexão durante a leitura sem salvar uma resposta parcial", async () => {
  let reads = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (reads++ === 0)
        controller.enqueue(new TextEncoder().encode('{"type":"delta","text":"Parcial"}\n'));
      else controller.error(Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }));
    },
  });
  await expect(
    readAssistantReply(
      new Response(body, { headers: { "content-type": "application/x-ndjson" } }),
      () => {},
    ),
  ).rejects.toThrow("Sua pergunta continua salva");
});
