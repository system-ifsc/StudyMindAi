import { isNetworkFailure, connectionInterruptedMessage } from "./connection-error";
export type AssistantSource = { name: string; id: string | null; excerpt?: string };
export type AssistantReply = { text?: string; error?: string; sources?: AssistantSource[] };

/** Bounded NDJSON parsing also accepts a final event without a newline. */
export async function readAssistantReply(
  response: Response,
  onDelta: (text: string) => void,
): Promise<AssistantReply> {
  if (!response.ok || !response.headers.get("content-type")?.includes("application/x-ndjson"))
    return response.json() as Promise<AssistantReply>;
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Resposta vazia.");
  const decoder = new TextDecoder();
  let buffer = "",
    text = "",
    bytes = 0;
  let result: AssistantReply | undefined;
  const consume = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as AssistantReply & { type: string };
    if (event.type === "error") throw new Error(event.error || "Resposta interrompida.");
    if (event.type === "delta") {
      text += event.text ?? "";
      onDelta(text);
    }
    if (event.type === "result") result = event;
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      bytes += value?.length ?? 0;
      if (bytes > 256_000)
        throw new Error("Resposta excede o limite seguro. Peça uma explicação mais curta.");
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) consume(line);
      if (done) {
        consume(buffer);
        break;
      }
    }
    if (!result?.text?.trim())
      throw new Error("A resposta foi interrompida. Seu pedido está salvo; tente novamente.");
    return result;
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (isNetworkFailure(error)) throw new Error(connectionInterruptedMessage);
    throw error;
  } finally {
    reader.releaseLock();
  }
}
