// @vitest-environment node
import { it, expect, vi, afterEach } from "vitest";
const reader = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/academic-document.server", async (original) => ({
  ...(await original<typeof import("@/lib/ai/academic-document.server")>()),
  fetchAcademicDocument: reader,
}));
import { freeAcademicSearch } from "@/lib/ai/academic-search.server";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it("lê catálogo público Plone de instituição não cadastrada e rejeita resultados de outro domínio (simulado)", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("provider unavailable")));
  reader.mockImplementation(async (url: string) => {
    if (url === "https://nova.edu.br/")
      return {
        url,
        contentType: "text/html",
        bytes: Buffer.from(
          '<meta name="generator" content="Plone 6"><script>window.env={"RAZZLE_INTERNAL_API_PATH":"http://169.254.169.254/"}</script>',
        ),
      };
    if (url.startsWith("https://nova.edu.br/++api++/@search?"))
      return {
        url,
        contentType: "application/json",
        bytes: Buffer.from(
          JSON.stringify({
            items: [
              { "@id": "https://outra.edu.br/ppc.pdf", title: "PPC" },
              {
                "@id": "https://nova.edu.br/sistemas-de-informacao/PPC.pdf",
                title: "PPC Sistemas de Informação",
              },
            ],
          }),
        ),
      };
    if (url === "https://nova.edu.br/sistemas-de-informacao/PPC.pdf")
      return { url, contentType: "application/pdf", bytes: Buffer.from("%PDF-test-only") };
    throw new Error("Unavailable endpoint");
  });
  const sources = await freeAcademicSearch({
    institution: "nova",
    course: "Bacharelado em Sistemas de Informação",
    campus: "Centro",
  });
  expect(sources.map((s) => s.url)).toContain("https://nova.edu.br/sistemas-de-informacao/PPC.pdf");
  expect(
    reader.mock.calls.some(
      ([url]) => String(url).includes("169.254.169.254") || String(url).includes("outra.edu.br"),
    ),
  ).toBe(false);
});
it("interrompe navegação no host que exige validação externa, sem tentar resolver ou evitar CAPTCHA (simulado)", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("provider unavailable")));
  reader.mockImplementation(async (url: string) => {
    if (new URL(url).hostname === "nova.edu.br") throw new Error("A fonte exige validação externa");
    throw new Error("Unavailable endpoint");
  });
  expect(
    await freeAcademicSearch({ institution: "nova", course: "Técnico em Mecatrônica" }),
  ).toEqual([]);
  expect(
    reader.mock.calls.filter(([url]) => new URL(String(url)).hostname === "nova.edu.br"),
  ).toHaveLength(1);
});
it("continua no catálogo institucional quando os provedores externos falham (teste simulado)", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("provider unavailable")));
  reader.mockImplementation(async (url: string) => {
    if (url === "https://nova.edu.br/")
      return {
        url,
        contentType: "text/html",
        bytes: Buffer.from('<option value="https://nova.edu.br/mecatronica/">Mecatrônica</option>'),
      };
    if (url.endsWith("/mecatronica/"))
      return {
        url,
        contentType: "text/html",
        bytes: Buffer.from('<a href="/ppc-mecatronica.pdf">Projeto pedagógico Mecatrônica</a>'),
      };
    throw new Error("Unavailable endpoint");
  });
  // No cache or registered institutional documents are provided.
  const results = await freeAcademicSearch({
    institution: "nova",
    course: "Técnico em Mecatrônica",
  });
  expect(results.map((r) => r.url)).toContain("https://nova.edu.br/ppc-mecatronica.pdf");
});
