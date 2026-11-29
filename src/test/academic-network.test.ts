// @vitest-environment node
import { it, expect, vi, afterEach } from "vitest";
import { EventEmitter } from "node:events";
import { gzipSync } from "node:zlib";
const mocks = vi.hoisted(() => ({ lookup: vi.fn(), get: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: mocks.lookup }));
vi.mock("node:https", () => ({ get: mocks.get }));
import {
  fetchAcademicDocument,
  publicAcademicAddress,
  institutionalLinks,
} from "@/lib/ai/academic-document.server";
afterEach(() => vi.resetAllMocks());
it("descobre PDFs incorporados sem aceitar origens privadas ou protocolos ativos", () => {
  const links = institutionalLinks(
    '<iframe src="/documentos/a.pdf#page=2"></iframe><embed src="/documentos/b.pdf"><object data="/documentos/c.pdf?download=1"></object><iframe src="http://127.0.0.1/ppc.pdf"></iframe><embed src="javascript:alert(1)"><object data="https://example.com/ppc.pdf"></object>',
    "https://curso.edu.br/",
  );
  expect(links.map((link) => link.url)).toEqual([
    "https://curso.edu.br/documentos/a.pdf",
    "https://curso.edu.br/documentos/b.pdf",
    "https://curso.edu.br/documentos/c.pdf?download=1",
  ]);
  expect(mocks.get).not.toHaveBeenCalled();
});
it("consulta links legados somente por HTTPS e continua rejeitando hosts privados", () => {
  const links = institutionalLinks(
    '<a href="http://curso.edu.br/PPC.pdf">PPC</a><a href="http://127.0.0.1/PPC.pdf">PPC</a>',
    "https://curso.edu.br/",
  );
  expect(links).toEqual([{ url: "https://curso.edu.br/PPC.pdf", title: "PPC" }]);
  expect(mocks.get).not.toHaveBeenCalled();
});
it("não confunde notícia pedagógica ou parâmetros da consulta com um PPC", () => {
  expect(
    institutionalLinks(
      '<a href="/noticia?q=ppc">Projeto ressalta caráter pedagógico da reciclagem</a>',
      "https://curso.edu.br/",
    ),
  ).toEqual([]);
  expect(
    institutionalLinks(
      '<a href="/projeto-pedagogico-do-curso/">Projeto Pedagógico do Curso</a>',
      "https://curso.edu.br/",
    ),
  ).toHaveLength(1);
});
function response(status: number, headers: Record<string, string>, bytes = Buffer.alloc(0)) {
  mocks.get.mockImplementationOnce(
    (_url: unknown, _options: unknown, callback: (response: unknown) => void) => {
      const request = new EventEmitter() as EventEmitter & { destroy: (error?: Error) => void };
      request.destroy = (error) => {
        if (error) request.emit("error", error);
        request.emit("close");
      };
      const reply = new EventEmitter() as EventEmitter & {
        statusCode: number;
        headers: unknown;
        destroy: () => void;
      };
      reply.statusCode = status;
      reply.headers = headers;
      reply.destroy = () => request.emit("close");
      queueMicrotask(() => {
        callback(reply);
        if (status === 200) {
          reply.emit("data", bytes);
          reply.emit("end");
          request.emit("close");
        }
      });
      return request;
    },
  );
}
it("bloqueia redes internas IPv4/IPv6 e permite endereços públicos", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fd00::1",
    "2001:db8::1",
  ])
    expect(publicAcademicAddress(ip), ip).toBe(false);
  expect(publicAcademicAddress("8.8.8.8")).toBe(true);
  expect(publicAcademicAddress("2606:4700:4700::1111")).toBe(true);
});
it("revalida DNS no redirecionamento e impede que o destino leia a rede privada", async () => {
  mocks.lookup
    .mockResolvedValueOnce([{ address: "8.8.8.8", family: 4 }])
    .mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);
  response(302, { location: "https://metadata.edu.br/documento" });
  await expect(fetchAcademicDocument("https://instituicao.edu.br/ppc")).rejects.toThrow(
    "rede não permitido",
  );
  expect(mocks.get).toHaveBeenCalledTimes(1);
});
it("não segue downgrade para HTTP nem validação externa de acesso", async () => {
  mocks.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
  response(302, { location: "http://instituicao.edu.br/ppc" });
  await expect(fetchAcademicDocument("https://instituicao.edu.br/ppc")).rejects.toThrow(
    "validação externa",
  );
  expect(mocks.get).toHaveBeenCalledTimes(1);
});
it("decodifica páginas gzip sem confundir bytes comprimidos com HTML", async () => {
  mocks.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
  response(
    200,
    { "content-type": "text/html", "content-encoding": "gzip" },
    gzipSync("<h1>PPC oficial</h1>"),
  );
  const result = await fetchAcademicDocument("https://instituicao.edu.br/ppc");
  expect(result.bytes.toString()).toBe("<h1>PPC oficial</h1>");
  const options = mocks.get.mock.calls[0]![1];
  let pinned = "";
  options.lookup("ignored", {}, (_error: unknown, address: string) => {
    pinned = address;
  });
  expect(pinned).toBe("8.8.8.8");
});
it("rejeita ciclos de redirecionamento", async () => {
  mocks.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
  response(302, { location: "https://instituicao.edu.br/ppc" });
  await expect(fetchAcademicDocument("https://instituicao.edu.br/ppc")).rejects.toThrow("circular");
});
