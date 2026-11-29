import { mkdir, writeFile } from "node:fs/promises";
await mkdir("data/ppc-real", { recursive: true });
const sources = [
  ["ufsc", "https://computacao.paginas.ufsc.br/files/2020/06/PPC2020EngComputacao.pdf"],
  [
    "ifsc",
    "https://sig.ifsc.edu.br/sigrh/downloadArquivo?idArquivo=285685&key=c7ea0167e292e630373fe94e0c1be42d",
  ],
  [
    "ifrs",
    "https://ifrs.edu.br/canoas/wp-content/uploads/sites/6/2024/02/Versao-3-PPC-Tecnico-em-Desenvolvimento-de-Sistemas-Canoas-proposta-2023.pdf",
  ],
];
for (const [name, url] of sources) {
  const r = await fetch(url, { signal: AbortSignal.timeout(45000) });
  const b = Buffer.from(await r.arrayBuffer());
  console.log(
    JSON.stringify({
      name,
      url,
      status: r.status,
      bytes: b.length,
      signature: b.subarray(0, 5).toString(),
    }),
  );
  if (r.ok && b.subarray(0, 5).toString() === "%PDF-")
    await writeFile(`data/ppc-real/${name}.pdf`, b);
}
