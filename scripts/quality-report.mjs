import { readFile, writeFile } from "node:fs/promises";
const root = new URL("../docs/quality-review/", import.meta.url);
const read = async (name) => JSON.parse(await readFile(new URL(name, root), "utf8"));
const unit = await read("unit-tests.json"),
  media = await read("media-pdf-tests.json");
const browser = await read("browser-tests.json"),
  quality = await read("browser-quality.json");
const fixes = await read("browser-exercise-fixes.json");
const cancellation = await read("media-cancel-tests.json");
const before = await read("load-before.json"),
  after = await read("load-after.json");
if (before.failure || after.failure || after.outcomes.some((row) => row.errors))
  throw new Error("A execução final de carga contém falhas; revise o relatório antes de gerar.");
const desktop = await read("accessibility-desktop.json"),
  mobile = await read("accessibility-mobile.json");
const ai = await read("local-ai.json");
const escape = (s) =>
  String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const scores = [
  [
    "Autenticação e isolamento",
    "9,0",
    "Limites por conta/origem, cabeçalhos de proxy confiáveis apenas por configuração, controle de concorrência e testes de isolamento. Não substitui auditoria externa de segurança.",
  ],
  [
    "SQLite e persistência",
    "9,0",
    "Reabertura, dados por proprietário, índices e persistência exercitados localmente.",
  ],
  [
    "Compatibilidade Supabase",
    "8,8",
    "Migrações aditivas, campos do contrato, RLS, importação e reabertura validados em PGlite. Supabase hospedado e Storage não foram alterados nem validados em produção.",
  ],
  [
    "Backups",
    "9,0",
    "Round-trip, remapeamento, rollback, WAL, checksum e restauração em pasta nova testados. Operação de recuperação de produção não foi executada.",
  ],
  [
    "Planejamento e métricas",
    "9,0",
    "Regras determinísticas preservadas e testadas; interface identifica o algoritmo. Não há validação longitudinal de ganho de aprendizagem.",
  ],
  [
    "Disciplinas e calendário",
    "8,8",
    "Cadastro manual, vínculos, exclusão sem referências órfãs e navegação preservados. Importação acadêmica depende da revisão do PPC; calendários externos não foram integrados ou testados.",
  ],
  [
    "Foco e sessões",
    "8,8",
    "Retomada e registro por client_id sem duplicação exercitados. Não foi realizado ensaio contínuo de várias horas em dispositivos físicos.",
  ],
  [
    "Metas e desempenho de estudo",
    "8,8",
    "Indicadores usam registros reais e regras determinísticas testadas. Os cálculos não demonstram melhora educacional individual sem acompanhamento longitudinal.",
  ],
  [
    "Flashcards",
    "9,0",
    "SRS, histórico de revisões, retomada e contraste corrigido. Validação automatizada não cobre todos os leitores de tela.",
  ],
  [
    "Exercícios",
    "9,0",
    "Persistência e retomada mantidas; opções nativas de rádio funcionam por teclado; controles avançados recolhidos.",
  ],
  [
    "Materiais",
    "8,8",
    "Biblioteca mais compacta, metadados compatíveis, importação e integração preservadas. Documentos extensos ainda exigem seleção de parte para IA.",
  ],
  [
    "Ferramentas de estudo e caderno de erros",
    "8,5",
    "Resumos, mapas, revisões e roteiros integram o Repo; retomada e salvamento parcial sem duplicação testados. Qualidade de conteúdos gerados por IA foi validada estruturalmente com respostas controladas.",
  ],
  [
    "Configurações e preferências",
    "9,0",
    "Prévia, confirmação e descarte, cinco paletas, quatro fontes, tema, som e persistência exercitados no navegador. Contraste completo de todas as combinações de paleta/fonte ainda não foi auditado.",
  ],
  [
    "Feedback",
    "8,0",
    "Formulário, validação, bloqueio em demonstração e integração SMTP controlada cobertos. Nenhuma mensagem foi enviada a terceiros e entrega real de e-mail não foi validada nesta etapa.",
  ],
  [
    "Assistente IA",
    "8,0",
    "Sessão e transporte separados da UI, streaming validado, contexto acadêmico explícito, recorte de fonte e erros sem respostas fabricadas. Precisão pedagógica de respostas reais não pôde ser validada sem modelo local.",
  ],
  [
    "Resumidor de vídeos",
    "8,0",
    "Upload retomável de até 256 MB/3 h, extração e segmentos, timestamps, cache privado e orçamento local. ASR real indisponível; integração do transcritor foi controlada nos testes. Links diretos continuam limitados a 8 MB.",
  ],
  [
    "PPC e OCR",
    "7,5",
    "PDFs oficiais locais e OCR real exercitados, links PDF incorporados reconhecidos com restrições de domínio/rede. Descoberta externa não foi revalidada; fontes corrompidas e estruturas variadas ainda requerem revisão humana; OCR limitado a 20 páginas sem texto.",
  ],
  [
    "Design e acessibilidade",
    "8,8",
    "Menos repetição no painel, estatísticas compactas e contexto organizado; identidade verde preservada. Auditoria axe das telas selecionadas e comparação visual; não equivale a certificação WCAG completa.",
  ],
  [
    "Desempenho",
    "8,2",
    "Histórico filtrado reduz tráfego; envio em partes limita memória do navegador. Leituras integrais de grandes contas continuam caras e o teste não mede capacidade de produção.",
  ],
  [
    "Cobertura e manutenção",
    "9,0",
    "Regressão local, PGlite, mídia, navegador, carga e axe com evidências. Há avisos de Fast Refresh e act nos testes, e cenários externos opcionais permanecem sem execução.",
  ],
];
const violations = [...desktop.results, ...mobile.results].reduce(
  (n, r) => n + r.violations.length,
  0,
);
const e2e = (s) =>
  `${s.expected} aprovados · ${s.unexpected} falhas · ${s.skipped} ignorados · ${s.flaky} instáveis`;
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StudyMind AI — revisão local de qualidade</title>
<style>body{margin:0;background:#f4f8f4;color:#17251b;font:16px/1.6 system-ui,sans-serif}main{max-width:1120px;margin:auto;padding:32px 20px}h1,h2,h3{line-height:1.25}h1{font-size:clamp(28px,5vw,44px)}h2{margin-top:40px}a{color:#126128}a:focus-visible,select:focus-visible{outline:3px solid #126128;outline-offset:4px}.card,figure{background:white;border:1px solid #d8e3d9;border-radius:18px;padding:20px;margin:16px 0}.grade{font-size:34px;color:#126128;font-weight:700}.muted{color:#485b4d}table{border-collapse:collapse;width:100%}td,th{padding:13px;text-align:left;border-bottom:1px solid #d8e3d9;vertical-align:top}th{background:#eaf3eb}td:nth-child(2){white-space:nowrap;font-weight:700}.scroll{overflow:auto}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}figure img{display:block;width:100%;height:auto;border:1px solid #d8e3d9}figcaption{font-weight:700;margin-bottom:12px}label{display:inline-block;margin:8px 20px 8px 0}select{display:block;padding:10px;margin-top:4px;font:inherit;border:1px solid #718775;border-radius:8px;background:white;color:inherit}code{overflow-wrap:anywhere}.notice{border-left:4px solid #99610d;padding-left:16px}@media(max-width:700px){.pair{grid-template-columns:1fr}td,th{padding:8px}main{padding:20px 12px}}</style>
<main><p class="muted">Revisão local · ${escape(new Date().toISOString())}</p><h1>StudyMind AI: correções e nova avaliação</h1>
<div class="card"><p class="grade">8,6 / 10</p><p>Avaliação técnica qualitativa, considerando as evidências e limitações das áreas abaixo. Não é métrica de precisão da IA, certificação de segurança ou prova de resultados educacionais. As limitações impedem atribuir 10/10.</p></div>
<p>Trabalho exclusivamente local: sem commit, push, Actions, publicação, mudança no Supabase de produção, alteração de APK ou habilitação de serviço pago. Os testes usam contas e bancos descartáveis; as migrações de produção estão apenas preparadas.</p>
<nav aria-label="Conteúdo do relatório"><a href="#testes">Testes</a> · <a href="#notas">Notas</a> · <a href="#interfaces">Capturas</a> · <a href="#limites">Limitações</a></nav><h2 id="testes">Resultados verificáveis</h2><div class="scroll"><table><thead><tr><th>Validação</th><th>Resultado registrado</th></tr></thead><tbody>
<tr><td>Regressão Vitest</td><td>${unit.numPassedTests} aprovados · ${unit.numFailedTests} falhas · ${unit.numPendingTests} opcionais ignorados. <a href="unit-tests.json">JSON</a></td></tr>
<tr><td>Mídia e PDFs locais</td><td>${media.numPassedTests} aprovados · ${media.numFailedTests} falhas. Exercita 3 PDFs oficiais, extração/segmentação real e OCR real. <a href="media-pdf-tests.json">JSON</a></td></tr>
<tr><td>Revalidação de mídia e APIs</td><td>${cancellation.numPassedTests} aprovados · ${cancellation.numFailedTests} falhas, incluindo cancelamento real com liberação de arquivos/reserva. É uma reexecução direcionada, não um acréscimo de cenários únicos. <a href="media-cancel-tests.json">JSON</a></td></tr>
<tr><td>Navegador — regressão</td><td>${e2e(browser.stats)}. <a href="browser-tests.json">JSON</a></td></tr>
<tr><td>Navegador — qualidade</td><td>${e2e(quality.stats)}. <a href="browser-quality.json">JSON</a>. Reexecução após a correção do rádio: ${e2e(fixes.stats)} (inclui auditoria axe da questão respondida). <a href="browser-exercise-fixes.json">Evidência</a></td></tr>
<tr><td>Acessibilidade automatizada</td><td>${desktop.results.length + mobile.results.length} estados verificados · ${violations} violações nos estados auditados. <a href="accessibility-desktop.json">Desktop</a> · <a href="accessibility-mobile.json">Celular</a></td></tr>
<tr><td>Build / TypeScript / lint</td><td>Build e verificação de tipos aprovados. Lint sem erros, com 14 avisos de Fast Refresh.</td></tr>
<tr><td>Carga progressiva</td><td>1.000, 5.000 e 15.000 mensagens; concorrência 1/4/8/16. 24 cenários e 348 requisições por etapa, sem erro na execução final. <a href="load-before.json">Antes</a> · <a href="load-after.json">Depois</a></td></tr>
<tr><td>Respostas reais de IA</td><td>${ai.available ? "Modelo local disponível: consulte o registro." : "Não disponíveis: nenhum modelo local instalado respondeu. Não foram chamadas APIs remotas ou pagas."} <a href="local-ai.json">Registro</a></td></tr>
</tbody></table></div>
<p class="notice">Não somar reexecuções como testes diferentes. A suíte padrão ignora 8 testes opcionais; 3 deles foram executados separadamente nos testes de mídia/PDF. Os restantes dependem de rede/provedor/produção. Nos testes de IA e transcrição, respostas controladas validam o fluxo, não a precisão do modelo.</p>
<p>O teste de mídia usou um tom sintético de 5 minutos e cerca de 9,6 MB: FFmpeg, upload, segmentação, offsets e cache foram reais; as falas retornadas pelo transcritor foram simuladas. O OCR usou um PDF gerado como imagem e reconheceu texto português com Tesseract real. O limite de 256 MB/3 horas está implementado e tem validação de limites; não foi realizado um ensaio integral de uma aula nesse tamanho máximo.</p>
<h2>O que mudou</h2><ul>
<li>Paridade de materiais, favoritos, pastas, origem de transcrição e histórico de revisões; nova migração para preservar também metadados em backups legados.</li>
<li>Proteção de autenticação por conta e origem, sem bloqueio global por volume de terceiros; limites de trabalho criptográfico e confiança explícita no proxy.</li>
<li>Vídeos com chunks de 2 MB, retomada, áudio mono segmentado em 120 s, cache por usuário/modelo/conteúdo, cotas de minutos e limpeza de arquivos temporários. Transcrição automática exige ASR local previamente configurado.</li>
<li>Assistente com consulta apenas da conversa ativa, renderização parcial moderada, validação de streaming, retry e contexto de documentos longos dividido explicitamente em partes.</li>
<li>OCR opcional com Poppler/Tesseract, indicação das páginas reconhecidas e avisos para conferência. Nenhuma extração inventa texto para páginas não reconhecidas.</li>
<li>Painel com menos recomendações repetidas, estatísticas compactas, ajustes de navegação/contexto e controles por teclado; correção de contraste nos flashcards.</li></ul>
<p>Arquivos centrais para revisão: <a href="../../supabase/migrations/202611280001_workspace_parity.sql">migração de paridade</a> · <a href="../../supabase/migrations/202611280002_legacy_backup_parity.sql">backup legado</a> · <a href="../../supabase/migrations/sqlite/0006_quality.sql">SQLite v6</a> · <a href="../../src/lib/local/auth.server.ts">autenticação</a> · <a href="../../src/lib/ai/video-jobs.server.ts">pipeline de mídia</a> · <a href="../../src/hooks/use-assistant-session.ts">sessão do assistente</a> · <a href="../../src/lib/ai/academic-ocr.server.ts">OCR local</a>.</p>
<h2>Desempenho: ganhos e gargalos</h2><p>Com 15.000 mensagens, a consulta de uma conversa passou de 15.000 para 300 registros: de 11.250.010 para 225.010 bytes, cerca de 98% menos. Em concorrência 16, o p95 dessa consulta foi de 4.584 ms para 587 ms. A leitura integral permaneceu um gargalo: p95 de 7.725 ms antes e 11.335 ms depois nesse cenário. Portanto, o ganho demonstrado é do carregamento filtrado, não de todas as operações.</p>
<p class="muted">Carga sintética sobre HTTP e SQLite reais, na mesma máquina de desenvolvimento com cerca de 3,65 GB de RAM. Latências são amostras locais, não capacidade de produção. RSS registrado é do cliente de carga. Uma execução simultânea com navegador e testes foi interrompida durante pressão de recursos, sem isolamento definitivo da causa; não foi considerada aprovada. <a href="combined-load-interrupted.json">Registro da interrupção</a>.</p>
<h2 id="notas">Notas por funcionalidade</h2><div class="scroll"><table><thead><tr><th>Área</th><th>Nota / 10</th><th>Justificativa e limite</th></tr></thead><tbody>${scores.map((r) => `<tr>${r.map((c) => `<td>${escape(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
<h2 id="interfaces">Interfaces antes e depois</h2><p>Capturas reais do navegador, com contas locais descartáveis e os mesmos dados de exemplo. A comparação cobre seis telas em desktop e celular. A auditoria axe cobriu os temas claro e escuro na paleta padrão, mas não todas as paletas ou estados possíveis.</p>
<label>Tela<select id="section">${["painel", "flashcards", "exercicios", "materiais", "assistente", "videos"].map((s) => `<option value="${s}">${s}</option>`).join("")}</select></label><label>Dispositivo<select id="device"><option value="desktop">Desktop</option><option value="mobile">Celular</option></select></label>
<div class="pair"><figure><figcaption>Antes</figcaption><a id="before-link"><img id="before" alt="Interface antes das correções"></a></figure><figure><figcaption>Depois</figcaption><a id="after-link"><img id="after" alt="Interface depois das correções"></a></figure></div>
<p>Estados interativos após as correções: <a href="../ui-report/screenshots/quality-after-desktop-flashcards-resposta.png">flashcard no desktop</a> · <a href="../ui-report/screenshots/quality-after-mobile-flashcards-resposta.png">flashcard no celular</a> · <a href="../ui-report/screenshots/quality-after-desktop-exercicios-questao.png">questão no desktop</a> · <a href="../ui-report/screenshots/quality-after-mobile-exercicios-questao.png">questão no celular</a>.</p>
<h2 id="limites">Limitações restantes e próximos passos</h2><ol><li>Validar respostas de um modelo real e transcrição de fala real quando houver provedor local disponível. Os testes controlados não demonstram acurácia.</li><li>Revalidar descoberta institucional em rede, sem aplicar migrações de produção. PDFs oficiais podem ter layout ou codificação de fonte defeituosos; nomes e ementas precisam de revisão.</li><li>Paginar bibliotecas e históricos integrais muito extensos. O filtro resolveu o fluxo da conversa ativa, mas não elimina o custo de exportações e leituras completas.</li><li>Testar leitores de tela reais e ampliar auditoria dos estados interativos. Zero violações axe nos estados auditados não comprova conformidade WCAG total.</li><li>Há avisos de Fast Refresh no lint, avisos act em alguns testes React e avisos de fonte na leitura de PDFs. APK e ambiente hospedado não receberam avaliação nova nesta etapa.</li></ol>
<p class="muted">As primeiras auditorias encontraram contraste insuficiente no texto auxiliar do botão Errei. A opacidade foi removida e a auditoria foi repetida. Evidências iniciais: <a href="accessibility-desktop-initial.json">desktop</a> e <a href="accessibility-mobile-initial.json">celular</a>.</p>
<p class="muted">Uma regressão foi interrompida ao identificar que o rádio oculto dos exercícios impedia o clique direto. O controle nativo passou a ficar visível, com área de alternativa clicável; clique, teclado e persistência foram revalidados. <a href="browser-interrupted.json">Execução interrompida</a>. Ela não conta como aprovação.</p>
</main><script>const section=document.getElementById('section'),device=document.getElementById('device');function update(){for(const stage of ['before','after']){const url='../ui-report/screenshots/quality-'+stage+'-'+device.value+'-'+section.value+'.png';document.getElementById(stage).src=url;document.getElementById(stage).alt=section.value+' em '+device.options[device.selectedIndex].text+': '+(stage==='before'?'antes':'depois');document.getElementById(stage+'-link').href=url;}}section.addEventListener('change',update);device.addEventListener('change',update);update();</script></html>`;
await writeFile(new URL("index.html", root), html);
console.log("Relatório local gerado em docs/quality-review/index.html");
