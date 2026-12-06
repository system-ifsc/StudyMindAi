<div align="center">

<img src="./public/favicon.svg" width="88" height="88" alt="Logo do StudyMind AI" />

# StudyMind AI

### Seu espaço para organizar, praticar e evoluir nos estudos.

Disciplinas, prazos, foco, revisões e materiais em uma experiência integrada, em português — com inteligência artificial quando você precisar.

![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![TanStack Start](https://img.shields.io/badge/TanStack-Start-FF4154?style=flat-square)
![SQLite](https://img.shields.io/badge/SQLite-persistente-003B57?style=flat-square&logo=sqlite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22.13%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)

[Recursos](#-uma-rotina-de-estudos-conectada) · [Começar](#-comece-em-poucos-passos) · [Arquitetura](#-por-dentro-do-projeto) · [Hospedagem](#-coloque-no-ar) · [Android](#-studymind-no-android)

</div>

---

## 🎬 Conheça o StudyMind AI em 42 segundos

[![Assistir ao vídeo de apresentação do StudyMind AI](./video/capa.jpg)](./video/studymind-propaganda.mp4)

**[▶ Assistir ao vídeo](./video/studymind-propaganda.mp4)** · [Roteiro e bastidores](./video/README.md)

Menos dispersão. Mais direção. Veja como conectar planejamento, foco e revisão na sua rotina de estudos. Vídeo em HD, com textos em português e trilha instrumental, sem locução.

## 🌱 Aprender com mais organização

O **StudyMind AI** reúne as etapas da rotina de estudos: entender o que precisa ser feito, reservar tempo, estudar com foco e revisar o aprendizado. Em vez de espalhar atividades, arquivos e anotações entre várias ferramentas, o estudante acompanha tudo em um único ambiente.

A aplicação tem interface responsiva, modos claro e escuro e preferências de aparência. Funciona com **servidor próprio e SQLite persistente por padrão**, sem depender de Supabase ou de um provedor de IA para cadastrar uma conta e salvar os estudos. Supabase é uma alternativa para autenticação, banco e armazenamento.

> **Planejamento é algoritmo; assistência é IA.** O planejador é determinístico e usa prazos, prioridades e disponibilidade. O tutor e a geração de conteúdo dependem de um provedor configurado no servidor. Sem configuração, o aplicativo informa a indisponibilidade e não simula respostas.

## ✨ Uma rotina de estudos conectada

| Etapa                     | O que você encontra                                                                                                                         |
| :------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------ |
| **Organizar**             | Painel da rotina, disciplinas, atividades com prazo e prioridade, calendário e disponibilidade semanal.                                     |
| **Planejar**              | Distribuição de atividades em blocos de estudo, indicação do que não coube na agenda e planejamento adaptativo com evidências do histórico. |
| **Manter o foco**         | Pomodoro, pausas e registro de sessões associado aos estudos.                                                                               |
| **Revisar**               | Flashcards com repetição espaçada, em uma variação simplificada do SM-2, com avaliação de dificuldade.                                      |
| **Praticar**              | Banco fixo de exercícios por curso, questionários, simulados e histórico de respostas.                                                      |
| **Consultar materiais**   | Importação de TXT, Markdown, PDF, DOCX e PPTX, preservação do original e leitura do texto extraído.                                         |
| **Estudar com IA**        | Tutor com contexto de materiais, resumos, tópicos principais, conceitos, guias de revisão, flashcards e questões geradas.                   |
| **Acompanhar a evolução** | Metas, minutos estudados, sessões e indicadores de acerto por tópico.                                                                       |
| **Cuidar dos dados**      | Exportação e importação de estudos, arquivos privados e recuperação de conta conforme o backend escolhido.                                  |

### Materiais que viram prática

Importe um material, consulte seu conteúdo e, com IA configurada, transforme-o em resumo, guia, flashcards, questionário ou simulado. As ferramentas incluem questões de múltipla escolha, verdadeiro ou falso e discursivas; a correção discursiva usa o provedor de IA.

- **TXT e Markdown:** até 1 MB por arquivo.
- **PDF, DOCX, PPTX e imagens PNG/JPG/WebP:** até 10 MB por arquivo. Imagens usam OCR local para extrair texto; não há interpretação geral de gráficos ou transcrição de áudio/vídeo.
- **Texto extraído:** até 200 mil caracteres por material.
- **PDF digitalizado:** OCR local em português e inglês, para até 20 páginas sem texto. O primeiro uso depende do download dos idiomas; a qualidade do reconhecimento varia com o documento.

### Revisão conectada

- **Prova amanhã:** no Planejador, escolha um material e de 15 a 180 minutos. O roteiro determinístico distribui o tempo entre diagnóstico, revisão essencial e prática. As etapas podem ser adicionadas ao calendário; a geração de conteúdo depende da IA configurada.
- **Caderno de erros:** em Exercícios, retome questões erradas e transforme explicações em flashcards. Uma nova tentativa é registrada sem apagar o erro original. Respostas antigas do banco fixo não armazenavam a alternativa escolhida; o app informa quando esse detalhe não está disponível.
- **Semana alterada:** simule dias indisponíveis ou menos minutos hoje, sem mudar o perfil ou as atividades salvas.
- **Cartões por IA:** confira e edite perguntas e respostas antes de incluí-las no SRS. Os intervalos futuros também aparecem nas opções de avaliação da revisão.
- **Tutor e fontes:** modo, nível e materiais ficam visíveis. Citações literais são conferidas contra o documento e podem ser abertas no contexto. Essa conferência não certifica toda a resposta. Uma checagem aritmética limitada auxilia equações quadráticas com coeficientes inteiros; não é um verificador matemático geral.
- **Leitura:** fórmulas são renderizadas com MathML acessível e comandos inseguros desativados. Resumos oferecem uma estimativa de tempo de leitura. A leitura por voz depende do navegador; roteiros de podcast não são arquivos de áudio.

### Contextos de estudo

O catálogo preserva **Informática para Internet**, **Agroecologia**, **Biotecnologia** e **Mecatrônica** e também oferece **Ensino médio**, **ENEM e vestibulares** e **Outro curso**. As disciplinas podem ser personalizadas para combinar contextos acadêmicos na mesma agenda. A opção é escolhida no onboarding e pode ser alterada nas configurações. O banco fixo informa sua cobertura; não representa todas as matérias de cada contexto.

As sugestões ajudam a começar; **não representam uma matriz curricular oficial**.

## 🚀 Comece em poucos passos

**Requisitos:** Node.js **22.13 ou superior** e npm.

```bash
npm ci
npm run setup:check
npm run dev
```

Acesse **http://localhost:8080/cadastro**, crie sua conta, confirme o e-mail recebido e conclua o onboarding. A recuperação de senha também envia um link por e-mail.

O banco é criado automaticamente em `data/studymind.sqlite`. Os dados permanecem após recarregar a página ou reiniciar o servidor.

Para personalizar a configuração, copie o modelo de ambiente:

```bash
cp .env.example .env
```

O [arquivo de exemplo](./.env.example) já seleciona o backend local. Não é necessário configurar serviços externos para começar.

**Quer explorar sem uma conta?** Com o servidor rodando, abra **http://localhost:8080/demo/painel**. A demonstração usa dados em memória, separados do banco real, e perde as alterações ao recarregar.

## 🧭 Por dentro do projeto

O StudyMind combina uma interface React com rotas e servidor TanStack Start. As regras de negócio ficam separadas da interface, e o acesso aos dados passa por um contrato comum, o **Repo**.

```mermaid
flowchart TD
    UI[Interface React · TanStack Start] --> CORE[Regras puras: planejamento, SRS e métricas]
    UI --> REPO[Contrato Repo]
    REPO --> LOCAL[Backend local · SQLite]
    REPO --> CLOUD[Backend opcional · Supabase]
    REPO --> DEMO[Demonstração · memória]
    UI --> API[API autenticada /api/assistant]
    API --> AI[Provedor de IA configurado no servidor]
```

### Tecnologias

| Camada                  | Tecnologias                                                           |
| :---------------------- | :-------------------------------------------------------------------- |
| Interface               | React 19, TypeScript, Tailwind CSS 4, Radix UI e Lucide               |
| Aplicação e rotas       | TanStack Start, TanStack Router, TanStack Query e Vite 8              |
| Servidor                | Node.js e Nitro                                                       |
| Persistência padrão     | SQLite local no servidor                                              |
| Backend opcional        | Supabase Auth, PostgreSQL com RLS e Storage privado                   |
| Inteligência artificial | AI SDK e provedor compatível com Chat Completions                     |
| Documentos              | PDF.js, Tesseract.js e extração de texto OOXML                        |
| Validação e qualidade   | Zod, Vitest, Testing Library, PGlite, Playwright, ESLint e TypeScript |
| Publicação independente | Docker Compose e Caddy com HTTPS                                      |
| Android                 | Aplicativo híbrido com WebView                                        |

### Mapa do código

```text
src/
├── components/
│   ├── app/               # Estrutura do app, tutorial e conteúdo Markdown
│   ├── sections/          # Telas de estudo, prática e conta
│   └── ui/                # Componentes de interface
├── lib/
│   ├── core/              # Regras puras: planner, SRS, métricas e validações
│   ├── repo/              # Contrato e adaptadores local, cloud e memória
│   ├── local/             # Autenticação, API e banco locais
│   ├── auth/              # Fluxos e integração de autenticação
│   └── ai/                # Integração de IA exclusiva do servidor
├── routes/                # Rotas públicas, autenticadas e APIs
└── test/                  # Testes de regras, componentes e integrações
android/                   # Cliente Android e instruções de build
e2e/                       # Fluxos de navegador com Playwright
supabase/migrations/       # Migrações SQL versionadas, incluindo SQLite
scripts/                   # Setup, diagnóstico, backup e autorização Gmail
docs/                      # Operação, avaliações e planejamento de entregas
```

### Decisões que sustentam a aplicação

- **Regras verificáveis:** planejamento, repetição espaçada e métricas são funções puras em [core](./src/lib/core), com testes em [core.test.ts](./src/test/core.test.ts). Mesmas entradas produzem o mesmo planejamento.
- **Isolamento de dados:** toda operação de dados da interface usa o [Repo](./src/lib/repo). Contas reais usam SQLite ou Supabase; a demonstração usa memória.
- **Sessões idempotentes:** cada sessão de estudo recebe um `client_id` no cliente e é registrada por upsert em `(user_id, client_id)`.
- **IA no servidor:** as chamadas ficam em [ai](./src/lib/ai), através de `/api/assistant`, com verificação de Bearer e cotas de uso.
- **Evolução do banco:** alterações de schema ficam em [migrações versionadas](./supabase/migrations), sem reescrever histórico aplicado ou apagar dados de produção.

## 🔐 Escolha onde seus dados ficam

|                | Local — padrão             | Supabase — opcional                           | Demonstração                           |
| :------------- | :------------------------- | :-------------------------------------------- | :------------------------------------- |
| Persistência   | SQLite no servidor         | PostgreSQL e Storage                          | Memória                                |
| Acesso         | E-mail e senha próprios    | Supabase Auth; Google opcional                | Sem conta real                         |
| Recuperação    | Link por e-mail            | Fluxo de recuperação por e-mail               | Não se aplica                          |
| Infraestrutura | Node com disco persistente | Projeto Supabase e servidor da aplicação      | A mesma aplicação, com Repo em memória |
| Indicação      | Hospedagem independente    | Instalações que preferem serviços gerenciados | Explorar a interface                   |

### Backend local

Sem configuração Supabase, o aplicativo seleciona SQLite. Para fixar essa escolha, use:

```dotenv
VITE_BACKEND=local
LOCAL_DATA_DIR=./data
```

A autenticação local usa cookie **HttpOnly**, senhas com **scrypt** e Bearer curto para acesso à API de IA. Novas contas precisam confirmar o e-mail antes do primeiro login. Contas existentes mantêm o acesso. Os links são de uso único: confirmação em até 24 horas e recuperação em até 30 minutos. Redefinir a senha encerra as sessões anteriores; códigos de recuperação de contas antigas continuam aceitos pela API legada.

Configure `AUTH_SMTP_HOST`, `AUTH_SMTP_PORT`, `AUTH_SMTP_SECURE`, `AUTH_SMTP_FROM`, `AUTH_SMTP_USER` e `AUTH_SMTP_PASSWORD` no servidor, ou reutilize `GMAIL_SENDER` e `GMAIL_APP_PASSWORD`. Em produção, `APP_ORIGIN` deve ser o endereço público HTTPS da aplicação; em desenvolvimento o padrão é `http://localhost:8080`. Nenhuma credencial usa prefixo `VITE_`. Sem envio configurado, o cadastro informa a falha e pode ser repetido. Reenvie a confirmação pela tela de login após tentar entrar em uma conta pendente. O login Google fica oculto no modo local.

Perfil, atividades, sessões, cartões, metas, materiais, conversas, simulados e arquivos privados são persistidos no servidor e separados por usuário. A pasta de dados deve permanecer privada e fora do Git.

Cliente e servidor precisam usar o mesmo backend. A aplicação não troca de banco automaticamente quando ocorre uma falha de rede. Alterações em variáveis `VITE_*` exigem novo build em produção.

<details>
<summary><strong>Configurar Supabase</strong></summary>

1. Crie um projeto no [painel Supabase](https://supabase.com/dashboard).
2. No ambiente, defina `VITE_BACKEND=supabase`, `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`. Use a chave **publishable** ou anon pública. Configure também `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` com os mesmos valores para o servidor.
3. Copie a conexão PostgreSQL do painel **Connect** para `DATABASE_URL`. Se a rede não tiver IPv6, use o pooler de sessão. Execute `npm run db:setup` para aplicar tabelas, RLS, Storage privado e demais migrações.
4. Habilite cadastro e e-mail/senha em **Authentication**. Configure a Site URL e autorize as rotas `/auth/callback` e `/reset-password` na origem usada, incluindo `http://localhost:8080` em desenvolvimento.
5. Configure [SMTP próprio](https://supabase.com/docs/guides/auth/auth-smtp) para confirmação e recuperação por e-mail em produção.
6. Reinicie o servidor de desenvolvimento ou gere novo build na hospedagem.

Com confirmação habilitada, o cadastro envia o link de confirmação; o callback valida a sessão e encaminha ao onboarding. Se Auth entregar uma sessão imediatamente, o cadastro abre o onboarding diretamente.

**Google opcional:** configure o provedor Google no Supabase, autorize o callback do Supabase no Google Cloud e só então defina `VITE_GOOGLE_AUTH_ENABLED=true`.

O setup PostgreSQL registra checksums, aplica as migrações em transação e pode ser repetido. Ele recusa tabelas StudyMind preexistentes sem seu histórico de migrações. O [histórico legado Drizzle](./drizzle) não é a fonte para uma instalação nova.

**Supabase local:** com Docker e CLI atual (v2.108+ ou v3), execute:

```bash
npx supabase start
npx supabase status
```

Use a URL e as chaves informadas pela CLI. Nesse caminho, **não execute `db:setup`**, pois a CLI gerencia o histórico. O servidor de e-mails de teste fica em http://localhost:54324.

Contas SQLite não são transferidas automaticamente para Supabase. A transferência de autenticação e armazenamento exige um procedimento próprio.

</details>

## 🤖 Assistência com IA, do seu jeito

Escolha um provedor compatível com **Chat Completions** e configure no ambiente privado do servidor:

```dotenv
AI_BASE_URL=https://seu-provedor.example/v1
AI_MODEL=identificador-do-modelo
AI_API_KEY=sua-chave-privada
AI_DAILY_REQUEST_LIMIT=
AI_MONTHLY_REQUEST_LIMIT=
```

A URL e o modelo acima são exemplos: substitua pelos valores reais do provedor. As franquias mensais são Free: 15, Premium: 200 e Premium Plus: 600 créditos. Cada operação de IA custa 1 crédito, independentemente dos tokens e chamadas internas. Uma operação despachada ao provedor é contabilizada mesmo se falhar ou for cancelada. Conteúdos salvos, cache e ferramentas manuais não descontam créditos. Roteiro e narração são funções separadas; os trechos de uma mesma narração compartilham um crédito. A renovação ocorre no primeiro dia de cada mês UTC, sem acumular saldo. As variáveis opcionais de limite devem ser inteiros positivos e só restringem a franquia do plano.

O administrador concede créditos extras em qualquer quantidade inteira suportada e atribui planos a qualquer conta em Administrar → Gerenciar conta → Plano e créditos, com motivo auditado. Os extras não expiram, acumulam e são consumidos após a franquia mensal. Reenviar a mesma concessão não duplica o saldo. A expiração opcional se aplica apenas ao plano. Contas sem atribuição ou com plano expirado usam Free. Alterar plano preserva o consumo do mês. Esta configuração não ativa pagamentos. As migrações SQLite `0010` e `0011` são aplicadas na abertura do banco; no Supabase, aplique também `202612050001_plan_credits.sql` e `202612050002_admin_credit_grants.sql`. O saldo fica disponível em Configurações → Plano e créditos.

No modo Supabase, configure também `SUPABASE_SERVICE_ROLE_KEY` para as cotas no servidor. Essa chave administrativa não é necessária para cadastro/login e nunca deve ser exposta ao navegador.

O assistente permite conversar com contexto de materiais e manter histórico. As ferramentas geram conteúdo de revisão e atividades a partir do material fornecido. **Revise as respostas geradas antes de usá-las como referência.**

`GET /api/assistant` informa o estado da configuração; não valida saldo ou disponibilidade do modelo. Organização, planejamento, Pomodoro, flashcards manuais e exercícios fixos continuam disponíveis sem IA.

> Nunca coloque chaves de IA, service-role ou credenciais Gmail em variáveis `VITE_*`: elas são públicas e entram no build do cliente.

## ☁️ Coloque no ar

### Servidor próprio com Docker e HTTPS

O [Docker Compose](./compose.yaml) inclui servidor Node, SQLite em volume persistente e Caddy para HTTPS automático. Aponte o DNS do domínio para o servidor, libere as portas **80 e 443** e execute:

```bash
STUDYMIND_DOMAIN=estudos.seudominio.com docker compose up -d --build
```

Depois, acesse `https://estudos.seudominio.com/cadastro`.

O volume `study-data` preserva contas, arquivos e sessões ao recriar o contêiner. **Não use `docker compose down -v` para uma parada comum:** a opção `-v` apaga os volumes. Essa instalação cria um banco novo; não importa o banco de desenvolvimento automaticamente.

O contêiner não copia o ambiente privado local. Para habilitar IA ou feedback, configure as variáveis de servidor no serviço `app`.

### Servidor Node

```bash
npm run check
npm start
```

O comando `check` inclui o build, que gera `.output/server/index.mjs`. Também é possível gerar apenas com `npm run build`.

Para SQLite, use **disco persistente e uma única instância da aplicação** compartilhando o banco. Se o proxy usar uma origem interna diferente da pública, configure `APP_ORIGIN` com a origem HTTPS pública. Não exponha a pasta de dados como conteúdo estático.

### Vercel e outros ambientes sem disco persistente

Na Vercel, use **Supabase**. O build recusa o backend local nesse ambiente: SQLite em disco temporário, inclusive `/tmp`, não mantém as contas de forma persistente.

1. Configure `VITE_BACKEND=supabase`, as variáveis públicas Supabase e suas correspondentes de servidor no ambiente da hospedagem.
2. Aplique `npm run db:setup` em ambiente administrativo com `DATABASE_URL` privado.
3. Configure no Supabase a Site URL, os redirects de confirmação/recuperação no domínio publicado e SMTP.
4. Faça novo deploy e valide cadastro, confirmação, login e gravação de dados.

As variáveis opcionais de IA devem ser configuradas separadamente na hospedagem. O ambiente local não configura o deploy. Outros destinos dependem do [adaptador de servidor compatível com TanStack Start](https://tanstack.com/start/latest/docs/framework/react/guide/hosting); hospedagem apenas estática não executa as APIs.

## 📱 StudyMind no Android

**[📥 Baixar APK 1.0.2 para Android](./StudyMind-1.0.2-debug.apk)** — versão de desenvolvimento com correção das faixas brancas nas barras superior e inferior, incluindo Android 15. No GitHub, abra o arquivo e use **Download raw file** para baixar. Instale esta versão para receber a correção nativa; atualizar apenas o site não altera o APK 1.0.1 já instalado.

O projeto inclui um **cliente Android híbrido com WebView**, compatível com Android 8 ou superior. Ele abre a instalação web em uma janela de aplicativo e usa as mesmas contas e dados do servidor.

O APK depende de um **backend HTTPS acessível pelo aparelho**. Ele não executa Node, não mantém um banco independente no telefone e não oferece a interface completa offline.

Você pode gerar o APK pelo workflow **Android APK** no GitHub Actions ou pelo SDK local. Endereço do servidor, requisitos, comandos e limitações estão no [guia Android](./android/README.md).

O workflow gera um APK de desenvolvimento; publicação na Play Store requer assinatura release e validação própria. Testes de navegador móvel não substituem testes no WebView de um aparelho.

## 🧪 Desenvolvimento e qualidade

| Comando                     | Finalidade                                         |
| :-------------------------- | :------------------------------------------------- |
| `npm run dev`               | Iniciar o servidor de desenvolvimento              |
| `npm run setup:check`       | Diagnosticar a configuração sem imprimir segredos  |
| `npm run db:setup`          | Inicializar SQLite ou aplicar migrações PostgreSQL |
| `npm run lint`              | Verificar o código com ESLint                      |
| `npm run typecheck`         | Validar tipos da aplicação e dos testes E2E        |
| `npm test`                  | Executar testes com Vitest                         |
| `npm run test:watch`        | Executar testes em modo de acompanhamento          |
| `npm run build`             | Gerar a aplicação para produção                    |
| `npm run check`             | Executar lint, tipos, testes e build               |
| `npm run test:e2e`          | Validar fluxos de navegador com Playwright         |
| `npm start`                 | Iniciar o build de produção                        |
| `npm run backup:local -- …` | Criar ou restaurar snapshots administrativos       |

Para preparar os testes de navegador:

```bash
npx playwright install chromium
VITE_BACKEND=local npm run build
npm run test:e2e
```

Os E2E usam build local, contas de teste e um banco separado. Os cenários com cadastro verificam a saúde do backend local antes de criar contas. Ao terminar, execute `npm run build` novamente para gerar o build com a configuração habitual do projeto. Se seu ambiente estiver em Supabase, gere antes o build com `VITE_BACKEND=local`. Os cenários cobrem Chromium desktop e emulação de celular.

O [workflow de qualidade](./.github/workflows/quality.yml) executa lint, tipagem, testes, build e E2E, com relatórios em caso de falha. A suíte inclui regras de negócio, autenticação, isolamento, documentos, backup e integrações. Os testes PostgreSQL usam PGlite com schemas mínimos de Auth/Storage; envio real de e-mail, OAuth e serviços externos precisam de validação no ambiente publicado.

## 💾 Backup e operação

**Backup pela interface:** em Configurações, exporte um JSON v2 com perfil, dados de estudo, conversas, simulados e arquivos originais. O limite total é **64 MB**. A importação valida estrutura, referências e hashes, cria novos IDs e adiciona os dados à conta atual. **Reimportar cria cópias.** Backups v1 continuam aceitos; contas, senhas e sessões de acesso não fazem parte do JSON.

**Apagar conta:** em Configurações → Apagar conta, digite `APAGAR` para excluir a própria conta, seus arquivos e dados de estudo. As sessões são invalidadas e a demonstração não oferece essa ação. Exporte um backup antes, se quiser guardar seus estudos. Exportações e snapshots administrativos existentes não são alterados pela exclusão.

No SQLite, os dados vinculados e os arquivos temporários são removidos; conclua ou cancele processamentos de vídeo antes de excluir. No Supabase, aplique a migração [202612030001_delete_own_account.sql](./supabase/migrations/202612030001_delete_own_account.sql) antes de disponibilizar a função. O Repo verifica a migração, remove os arquivos pelo Storage e chama uma função restrita ao usuário autenticado para excluir a conta. Se a limpeza dos arquivos falhar, a conta permanece e a operação pode ser repetida; arquivos já removidos não são restaurados.

**Snapshot administrativo local:** inclui o backend SQLite completo, com contas, hashes de senhas, sessões e binários. Guarde-o como arquivo privado.

```bash
npm run backup:local -- create ./backups/studymind.sqlite
npm run backup:local -- restore ./backups/studymind.sqlite ./data-restaurada
```

A criação usa uma cópia consistente do SQLite e gera checksum. A restauração verifica integridade e exige uma pasta de destino que ainda não exista, preservando a instalação atual.

**Saúde e métricas:** `/api/health` verifica a aplicação e, no modo local, a consulta ao SQLite. No modo Supabase, identifica o serviço externo como não sondado. `/api/monitoring` exige Bearer com `MONITORING_TOKEN`; `MONITORING_LOG_DIR` habilita logs JSONL com rotação. Os contadores são por processo.

Consulte o [guia de operação e recuperação](./docs/operacao-e-recuperacao.md) para detalhes de restauração, monitoramento e limites transacionais do Storage no Supabase.

<details>
<summary><strong>💬 Configurar o envio de feedback</strong></summary>

A seção **Conta → Feedback** recebe nome, Gmail de contato, tipo e mensagem. A API autenticada persiste o texto antes do envio e só confirma sucesso quando o Gmail aceita a mensagem. Se houver falha, informa o erro e mantém o registro. A demonstração não envia feedback real.

O destino é fixo em `system.ifsc@gmail.com`. O endereço informado pelo usuário entra como `Reply-To`; o remetente é a conta autorizada do aplicativo. Os registros da tabela `app_feedback` ficam separados dos backups de estudos e entram nos snapshots completos do SQLite.

**Opção SMTP:** ative a verificação em duas etapas na conta remetente, crie uma [senha de app](https://myaccount.google.com/apppasswords) e configure `GMAIL_SENDER` e `GMAIL_APP_PASSWORD` no servidor. Não use a senha normal da conta. O envio usa TLS em `smtp.gmail.com:465`.

**Alternativa OAuth:** habilite Gmail API e consentimento no Google Cloud, crie um cliente do tipo Aplicativo para computador e mantenha o JSON de credenciais fora do repositório. Execute:

```bash
npm run feedback:authorize -- /caminho/privado/client_secret.json
```

Autorize a conta remetente com o escopo `gmail.send`. O script salva as credenciais no ambiente privado local sem exibi-las e não envia mensagens. Na hospedagem, configure `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` e `GMAIL_SENDER`, depois reinicie o serviço.

SMTP tem prioridade quando a senha de app está configurada. No OAuth externo em modo Testing, tokens com esse escopo expiram em sete dias; ajuste o status de publicação para uso contínuo. Consulte a [documentação OAuth do Google](https://developers.google.com/identity/protocols/oauth2/web-server).

</details>

## 📌 Limites atuais

- O Pomodoro permanece no navegador até a conclusão; não é um serviço de execução em segundo plano.
- O cache do navegador cobre assets públicos, sem oferecer operação completa offline ou armazenar páginas autenticadas e APIs.
- Preferências de aparência ficam no navegador. Sons e vibração dependem do dispositivo; notificações push ainda não estão disponíveis.
- OCR e geração de conteúdo dependem, respectivamente, da legibilidade do documento e da configuração do provedor de IA.
- O cliente Android tem limitações para OAuth, retorno por links externos e downloads `blob:`, detalhadas no seu guia.
- Mudar de SQLite para Supabase não transfere contas automaticamente; o backup de estudos não substitui a migração de autenticação.

## 📚 Explore a documentação

| Documento                                                         | Conteúdo                                                   |
| :---------------------------------------------------------------- | :--------------------------------------------------------- |
| [Operação e recuperação](./docs/operacao-e-recuperacao.md)        | Backup, restauração, monitoramento e validação operacional |
| [Aplicativo Android](./android/README.md)                         | Geração do APK, servidor HTTPS e testes em dispositivo     |
| [Modelo de ambiente](./.env.example)                              | Variáveis públicas e privadas disponíveis                  |
| [Migrações SQL](./supabase/migrations)                            | Evolução versionada dos bancos                             |
| [Roadmap de entregas](./docs/roadmap-delivery.md)                 | Planejamento e registro de entregas                        |
| [Saúde do projeto](./docs/project-health.md)                      | Avaliação técnica registrada                               |
| [Comparativo de funcionalidades](./docs/studyfetch-comparison.md) | Análise de recursos frente ao StudyFetch                   |

---

<div align="center">

**StudyMind AI** · Organize sua rotina. Pratique com intenção. Acompanhe sua evolução.

</div>

## Personalização por PPC

A configuração fica em **Configurações → Personalização acadêmica por PPC**. O estudante
informa instituição, câmpus, curso, modalidade e fase; o ano de ingresso é opcional.
As sugestões do catálogo dependem dos campos anteriores. A pesquisa fora do cache consulta
fontes públicas, mas depende da disponibilidade e indexação dos portais institucionais.

O Gemini usa `GEMINI_API_KEY` / `GEMINI_PPC_MODEL` ou reutiliza `AI_API_KEY` / `AI_MODEL`
quando o endpoint atual é do Gemini. O servidor verifica a resposta real: HTTP 404 permite
uma única alternativa de modelo; HTTP 429 não provoca tentativas repetidas nem ativa faturamento.
A busca gratuita combina resultados públicos, navegação institucional limitada e pesquisa
WordPress. Ela não contorna CAPTCHA, bloqueios antibot nem domínios externos não autorizados.
O envio do PDF ou de um link oficial permanece disponível.

PDFs são lidos no backend com PDF.js e limites de tamanho, páginas e tempo. Formatos com
cabeçalhos explícitos podem ser extraídos por regras determinísticas, identificadas como tal;
formatos não reconhecidos dependem do Gemini. Não há respostas acadêmicas fictícias.
Páginas sem texto, caracteres sem mapeamento Unicode e vigência desconhecida geram avisos.
Horas-aula são preservadas separadamente das horas-relógio. Sem evidência explícita, não há
conversão de unidades, inferência de início de vigência nem atribuição de fase a componentes livres.

Antes de aplicar, revise a matriz, a versão e a fonte. PDFs enviados não são certificados como
oficiais e não entram no catálogo público. Candidatos de análise são privados por usuário,
válidos por 24 horas; uma matriz já aplicada pode ser reutilizada para avançar de fase.
O navegador envia somente o identificador do candidato e a seleção acadêmica. O backend
recupera a matriz autorizada e valida identidade e ingresso antes de importar.

A importação de disciplinas, materiais e perfil é uma transação no SQLite ou uma RPC
restrita ao servidor no Supabase. IDs incluem conta, identidade acadêmica, documento/versão,
código e fase: disciplinas com nomes iguais em cursos diferentes não se misturam.
Reaplicar a mesma fase não duplica registros. O histórico permanece acessível.
Backups de estudos preservam a seleção acadêmica já validada na conta; não transformam
uma matriz fornecida no JSON em documento oficialmente validado.

As ferramentas priorizam disciplinas e materiais da fase atual. A geração de resumos,
flashcards, mapas e simulados recebe esse contexto; o banco geral de questões permanece
como conteúdo complementar. O planejador é **determinístico**: após reservar os prazos reais,
distribui a disponibilidade restante entre disciplinas da fase, ponderando carga horária e
sessões registradas. Os blocos são sugestões de estudo; não representam provas ou eventos
inventados. O calendário e as recomendações usam essas mesmas regras.

O cache oficial dura 30 dias. Travas persistidas e deduplicação em memória evitam processamentos
simultâneos repetidos; as chamadas Gemini continuam sujeitas às cotas diárias e mensais existentes.
O contexto acadêmico enviado à IA tem limite de tamanho e informa quando contém apenas excertos.

**Banco:** as migrações acadêmicas estão em `supabase/migrations/202611250001_academic.sql`
e `202611250002_academic_validation.sql`, com equivalentes SQLite 0003/0004. As migrações
PostgreSQL devem ser revisadas e autorizadas antes de aplicar em produção. O catálogo é
somente leitura para estudantes; candidatos, travas e RPC de aplicação são restritos ao servidor.
A RLS dos perfis é mantida e alterações acadêmicas diretas pelo frontend são bloqueadas.
`SUPABASE_SERVICE_ROLE_KEY` permanece exclusivamente no servidor.

Domínios `edu.br` e `gov.br` são aceitos. Instituições com outros domínios oficiais precisam
constar em `PPC_OFFICIAL_DOMAINS`, por exemplo `ufsc.br,ufpr.br`. Redirecionamentos validam
cada destino e cada endereço IP, com fixação de DNS e bloqueio de redes internas. Configure
os valores no servidor, seguindo `.env.example`; não use prefixo `VITE_` em segredos.

**Validação reproduzível:** a suíte comum testa provedores controlados, regras, transações,
segurança e isolamento. Os seguintes testes são explicitamente separados e usam fontes reais:

```bash
# PDFs oficiais baixados em data/ppc-real/ (não usa resposta simulada de IA)
PPC_REAL_FILES=1 npm test -- --maxWorkers=1 src/test/academic-real-documents.test.ts
# Rede pública e banco temporário; o teste desabilita Gemini para conferir o caminho gratuito
PPC_LIVE_TEST=1 node --env-file-if-exists=.env node_modules/vitest/vitest.mjs run src/test/academic-live.test.ts
# Chromium desktop e emulação Pixel; inclui envio do PDF real quando disponível
npm run test:e2e -- e2e/academic.spec.ts
```

As saídas distinguem descoberta automática, leitura por URL e envio manual. Um teste de
leitura por link não prova que o buscador encontrou o documento automaticamente.
O build Android exige JDK 17, Gradle compatível e SDK 35; emulação web não substitui
validação do APK em Android físico.

**Finalização em produção (25/11/2026):** as duas migrações acadêmicas foram aplicadas
com autorização, backup privado verificado em `backups/academic-*/`, ensaio com rollback
e comparação dos dados originais de 23 tabelas antes/depois. O procedimento de recuperação
fica junto ao backup em `recovery.json`; não publique esses arquivos. O comando administrativo
`node --env-file=.env scripts/ppc/verify-preservation.mjs` compara o banco com essa cópia.
`scripts/ppc/migrate-production.mjs` limita a aplicação às duas migrações acadêmicas,
confere checksums e executa o ensaio antes de aceitar `--apply`.

Os testes externos abaixo **criam contas descartáveis no Supabase configurado** e apagam
explicitamente seus materiais e disciplinas antes de remover as contas. Execute apenas
com autorização administrativa e com os PDFs oficiais previamente baixados:

```bash
PPC_PRODUCTION_TEST=1 node --env-file=.env node_modules/vitest/vitest.mjs run src/test/academic-production.test.ts --maxWorkers=1
# Requer build com a configuração Supabase e Chromium instalado
E2E_SUPABASE=1 node --env-file=.env node_modules/@playwright/test/cli.js test e2e/academic-production.spec.ts
```

A descoberta gratuita combina metadados Wikidata, Bing RSS, navegação institucional,
pesquisa pública de CMS, sitemaps e hipóteses limitadas de subdomínios acadêmicos.
Falhas de um provedor não cancelam as alternativas. URLs localizadas são hipóteses:
o backend ainda valida a identidade do documento. Não há resolução de CAPTCHA.
O relatório `docs/ppc-validation.json` distingue as comprovações reais das limitações
da descoberta automática, da cota Gemini e da compilação nativa Android.

**Validação da publicação e configuração remota:** a descoberta também utiliza formulários
públicos GET de Liferay/Plone e a API pública de busca Plone, quando identificada. Notícias
que apenas mencionam temas pedagógicos e palavras presentes somente na consulta não são
consideradas prova de um PPC. Ao encontrar proteção externa, o rastreador interrompe a
navegação daquele host; não resolve CAPTCHA, não envia tokens de sessão e não executa scripts.

```bash
# Descoberta real sem cache e sem URLs de documentos fornecidas: IFSC, IFRS e UTFPR
PPC_DISCOVERY_LIVE=1 node --env-file=.env node_modules/vitest/vitest.mjs run src/test/academic-discovery-live.test.ts --maxWorkers=1
# Apenas o site publicado, sem iniciar servidor local nem criar contas
E2E_PUBLISHED=1 node --env-file=.env node_modules/@playwright/test/cli.js test e2e/published.spec.ts
# Preflight: exibe nomes e presença das variáveis, nunca os valores privados
node --env-file=.env scripts/ppc/vercel-environment.mjs
```

O teste de descoberta falha explicitamente se não encontrar fontes; encontrar uma página
de PPC não certifica a extração da matriz. O teste publicado também falha se a versão por
PPC ainda não estiver implantada, mesmo quando a saúde e as páginas antigas funcionam.

A aplicação remota das variáveis exige sessão Vercel autenticada (`npx vercel login`) ou
`VERCEL_TOKEN` no ambiente privado do terminal. Com acesso autorizado, execute o mesmo
script com `--apply`: ele verifica que o projeto vinculado pertence a `studyminds.vercel.app`,
evita trocar o Supabase existente, preserva credenciais já configuradas, mescla
`PPC_OFFICIAL_DOMAINS`, cria preimagem privada em `backups/vercel-*/` e confere o resultado.
Mudanças de variáveis exigem novo deploy; o script não publica automaticamente nem altera
planos ou faturamento. Nunca envie arquivos privados ao GitHub ou os adicione ao pacote de deploy.

Após autenticação GitHub (`gh auth login`) e implantação do backend, o workflow existente
pode ser disparado com a origem explícita:

```bash
gh workflow run android.yml --repo system-ifsc/StudyMindAi --ref main -f server_url=https://studyminds.vercel.app
```

Uma execução histórica do workflow ou emulação móvel não certifica um APK atualizado.
Confirme a conclusão da nova execução e a presença do artefato `StudyMind-Android-debug`.

### Trabalho e validação exclusivamente locais

O fluxo local usa SQLite, sem exigir contas no GitHub, Vercel ou Supabase. Para não usar
o backend selecionado no arquivo privado de configuração, escolha explicitamente o modo
local e uma pasta separada antes de iniciar:

```bash
VITE_BACKEND=local LOCAL_DATA_DIR=./data/local-development npm run dev
VITE_BACKEND=local npm run build
PPC_REAL_FILES=1 npm test -- --maxWorkers=1
npm run test:e2e -- e2e/academic.spec.ts e2e/study.spec.ts
```

Os testes Playwright locais usam SQLite em `test-results/server-data`, desativam a IA externa
e não precisam publicar o projeto. Execute build, testes unitários e navegador sequencialmente
em máquinas com pouca memória. Os PDFs reais opcionais devem estar em `data/ppc-real`;
sem eles, os testes correspondentes são explicitamente ignorados.

A descoberta gratuita (metadados públicos, busca e catálogos institucionais) é executada
antes da pesquisa Gemini. A extração determinística dos formatos reconhecidos funciona
sem chave de IA. Portais protegidos exigem leitura pelo próprio estudante e envio voluntário
do PDF, cuja origem permanece marcada como não verificada. Sem PPC, o estudante pode
cadastrar disciplinas e materiais manualmente e continuar usando o histórico e o planejador.

Uma alternativa opcional é um servidor **local** compatível com Chat Completions, como
[Ollama](https://docs.ollama.com/api/openai-compatibility), com modelo já instalado:
`AI_BASE_URL=http://127.0.0.1:11434/v1`, `AI_MODEL=<modelo instalado>` e `AI_API_KEY=`.
Chave vazia é aceita somente para loopback exato; provedores remotos continuam exigindo
credenciais. Essa configuração não instala modelos, não ativa nuvem ou faturamento e não
substitui a descoberta institucional por pesquisa inventada. Sem servidor disponível, a
interface informa a indisponibilidade e mantém as ferramentas manuais acessíveis.

## Melhorias locais de qualidade (28/11/2026)

As migrações novas `202611280001_workspace_parity.sql` e
`202611280002_legacy_backup_parity.sql` acrescentam organização de materiais,
origem de transcrições e histórico de revisão ao PostgreSQL, incluindo o importador
legado. A suíte PGlite aplica o histórico completo em banco temporário, com RLS,
isolamento e rollback. **Preparar e testar essas migrações não as aplica em produção.**
Os tipos gerados permanecem gerados. SQLite usa a migração aditiva `0006_quality.sql`.

A autenticação não tem mais um bloqueio compartilhado por todas as contas.
Tentativas são limitadas por conta e pela origem nativa em acesso direto, ou pelo
IP informado por um proxy explicitamente confiável. Logins bem-sucedidos removem
apenas sua própria reserva de origem, sem apagar falhas anteriores.
`AUTH_TRUST_PROXY=true` só é adequado se o proxy substituir `X-Real-IP`; o Caddy e
o Compose incluídos fazem isso. Em acesso direto, use `false`. Trabalho de hash
concorrente também é limitado; saturação retorna uma falha breve, sem bloquear
outras contas por quinze minutos.

No modo local de transcrição, o envio de **arquivos de aula de até 256 MB e 3 horas** usa partes de 2 MB,
retomada e extração de áudio mono de 16 kHz com FFmpeg, dividido em trechos de
120 segundos. O serviço `LOCAL_TRANSCRIPTION_URL` precisa estar instalado e
configurado em loopback; somente HTTP local é aceito, sem redirecionamentos.
O projeto inclui um serviço local de transcrição com Whisper em CPU. Com
[uv](https://docs.astral.sh/uv/) e FFmpeg instalados, execute:

```bash
npm run transcription:setup -- --configure
npm run transcription:start
```

O primeiro comando baixa Python isolado, dependências e o modelo multilíngue
`base` em `data/transcription/` e configura apenas as variáveis de transcrição
no arquivo privado de ambiente. O segundo mantém o serviço em
`127.0.0.1:9000`; deixe esse terminal aberto e reinicie o StudyMind em outro
terminal. O serviço usa os modelos locais, sem downloads durante requisições,
e retorna legendas com tempos reconhecidos. Áudio sem fala reconhecível gera
um aviso. O resumo continua usando o provedor de IA configurado no servidor.
Com `VIDEO_TRANSCRIPTION_PROVIDER=local`, o serviço precisa rodar na mesma máquina
do backend Node; não é ativado automaticamente em hospedagem serverless.

Nenhum modelo, serviço remoto ou cobrança é habilitado automaticamente.
Timestamps vêm das legendas retornadas e são deslocados pela posição real do áudio.
Não são estimados pela extensão do texto. Os limites padrão são 180 minutos/dia e
1.800 minutos/mês por conta. Tentativas despachadas contam para o limite; cache
privado por conteúdo e modelo evita repetir trechos já concluídos.

Originais ficam em pasta privada temporária no servidor Node: são removidos ao
concluir ou descartar um envio e expiram após 24 horas, com coleta periódica.
Cancelar um processamento interrompe a tarefa, remove seus arquivos temporários e
libera a reserva de envio após a interrupção. Até três envios por
conta e dois processamentos simultâneos limitam recursos; o cache expira em sete
dias. Isso exige disco gravável/persistente e FFmpeg/FFprobe. Esse modo local não é adaptado a funções serverless efêmeras; para esse ambiente,
use o caminho Gemini descrito abaixo. O modo Supabase continua guardando os estudos. Links
diretos legados continuam limitados a 8 MB. Legendas e texto não precisam de ASR.
Transcrições aceitam até 200 mil caracteres; acima de 60 mil, o estudante seleciona
explicitamente a parte usada pela IA. O original permanece integral e o contexto
parcial fica identificado, inclusive ao salvar questionários.

PPCs sem camada de texto podem usar **Poppler e Tesseract locais**, com português
e inglês instalados. São aceitas até vinte páginas sem texto por documento, com
limites de tempo e resolução. `PPC_OCR_DATA_DIR` aponta para modelos já baixados;
sem essa pasta, os idiomas do sistema são usados. Nenhum idioma é baixado durante
uma requisição. Resultados de OCR exigem conferência visual de nomes, códigos e
cargas horárias; não certificam a matriz. Páginas ilegíveis e indisponibilidade do
OCR são informadas. A descoberta também reconhece PDFs incorporados em páginas
institucionais, sem contornar bloqueios ou dispensar a validação da identidade.

O assistente separa apresentação, estado/persistência e leitura do streaming.
Mensagens, fontes e avaliações são consultadas por conversa, sem carregar todas
as conversas da conta. Falta de evento final é tratada como interrupção, e a última
pergunta pode ser retomada sem duplicar seu registro. O planejador permanece um
algoritmo determinístico.

Validações reproduzíveis, exclusivamente locais:

```bash
VITE_BACKEND=local npm run build
npm run typecheck
npm test -- --maxWorkers=1
# Requer FFmpeg, Poppler, Tesseract, fontconfig e por/eng; usa áudio/PDF sintéticos.
# FFmpeg e OCR são reais; a resposta do transcritor nesse teste é controlada.
npm run test:local-media
# Exige o build local; provedores externos ficam desativados no servidor de teste.
npm run test:quality-browser
E2E_WORKERS=2 npm run test:e2e
# Só consulta Ollama já instalado em loopback. Não instala nem usa modelos cloud.
node scripts/validate-local-ai.mjs
```

As capturas `quality-before-*` e `quality-after-*`, os resultados da carga HTTP
progressiva e a disponibilidade de IA local ficam em `docs/quality-review/` e
`docs/ui-report/screenshots/`. O ensaio de carga usa contas sintéticas, mede 1.000,
5.000 e 15.000 mensagens e de 1 a 16 requisições simultâneas; RSS do cliente não é
RSS do servidor. Não prova capacidade de produção. Os testes de acessibilidade
usam axe-core/WCAG A/AA em desktop e emulação móvel, complementados por teclado;
não substituem uma avaliação completa com pessoas e tecnologias assistivas.

A [revisão de qualidade local](./docs/quality-review/index.html) reúne notas
justificadas, limitações, evidências JSON e comparação das capturas antes/depois.
O relatório pode ser regenerado com `node scripts/quality-report.mjs` após as
execuções de teste e captura correspondentes; reexecuções não contam como novos
cenários aprovados.

### Enviar vídeos sem transcrever manualmente

Em **Resumidor de vídeos**, escolha o arquivo de vídeo ou áudio. A aplicação envia
em partes de 2 MB ao servidor do StudyMind, extrai a fala e salva a aula automaticamente.
A transcrição pode ser conferida na aula salva, sem campos para digitar texto manualmente.
Depois do processamento, as ferramentas de resumo ficam disponíveis.

Com o provedor Gemini já configurado no servidor (`AI_BASE_URL`, `AI_API_KEY` e
`AI_MODEL`), o modo `VIDEO_TRANSCRIPTION_PROVIDER=auto` usa a API nativa de arquivos
para processar a mídia, inclusive em hospedagem sem FFmpeg ou Whisper. A tela
informa que o arquivo é enviado ao Gemini. O processamento consome a cota de IA
existente; não configura faturamento nem troca o modelo. `GEMINI_VIDEO_MODEL`
pode selecionar explicitamente outro modelo compatível, usando a mesma chave.
Uma chave `GEMINI_API_KEY` com `GEMINI_VIDEO_MODEL` também pode ser configurada.

Os tokens de upload são cifrados, vinculados à conta e expiram em quatro horas.
Somente o servidor acessa a credencial e os endereços do provedor. Arquivos são
removidos do Gemini ao concluir ou cancelar; se uma sessão for abandonada,
vale a expiração do próprio provedor. A transcrição salva permanece privada no
Repo da conta. O servidor agrupa as partes no tamanho exigido pelo Gemini (atualmente
8 MB), sem conectar o navegador diretamente ao provedor. As partes temporárias passam
pelo contrato Repo: diretório privado no modo local ou bucket privado `study-materials`
com as políticas de acesso da conta no modo Supabase. São removidas após cada grupo
confirmado e ao cancelar o envio. Esse fluxo não exige novas tabelas.
Os limites continuam sendo 256 MB por arquivo; vídeos com metadados de duração
acima de três horas são recusados. Saídas truncadas são recusadas, sem apresentar
uma transcrição parcial como completa. Não há marcações de tempo estimadas:
a transcrição Gemini é texto, e a do Whisper preserva os tempos reconhecidos.

Para exigir processamento local, defina `VIDEO_TRANSCRIPTION_PROVIDER=local`
e mantenha o serviço Whisper descrito acima disponível em loopback.

Validação real do fluxo (usa o provedor configurado; requer uma amostra pública
com fala, FFmpeg e build local para a etapa de navegador):

```bash
VIDEO_NATIVE_REAL_TEST=1 TRANSCRIPTION_SAMPLE=/caminho/amostra.flac node --env-file-if-exists=.env node_modules/vitest/vitest.mjs run --maxWorkers=1 src/test/video-native-real.test.ts
# Inclua VIDEO_BROWSER_REAL_TEST=1 para selecionar o MP4 no Chromium e conferir o resumo salvo.
```

Em 29/11/2026, a migração aditiva `202611280001_workspace_parity.sql` foi
aplicada ao ambiente publicado após backup privado verificado e ensaio com
rollback. A comparação preservou os dados originais de 26 tabelas e as políticas
de acesso. O procedimento restrito fica em `scripts/migrate-video-workspace.mjs`;
os backups e instruções de recuperação permanecem privados em `backups/`.
Isso não aplica as demais migrações pendentes.

### Áudio dos podcasts

O estúdio de podcast gera o roteiro pelo provedor de IA configurado. Quando há uma
chave Gemini no servidor, o botão **Ouvir podcast** gera áudio WAV em português pelo
servidor, sem depender de vozes instaladas no dispositivo. `PODCAST_TTS_MODEL` permite
configurar o modelo de fala; o padrão é `gemini-3.8-flash-lite-tts`, usando a API
Interactions com transcrição literal e instruções de voz separadas. Modelos 2.5 e
3.1 configurados explicitamente continuam usando a API Generate Content.

O episódio é salvo antes de preparar o áudio. Cada trecho gerado fica nos arquivos
privados do material pelo contrato Repo e é reutilizado nas próximas reproduções.
Uma operação de narração do episódio compartilha um crédito entre seus trechos e
tentativas no mês; áudio já salvo não
faz outra chamada ao provedor. As chaves nunca são enviadas ao navegador. Sem esse
provedor de áudio, a narração local só fica disponível se o dispositivo tiver vozes.

Teste real de geração, salvamento, áudio WAV, pausa e continuação no navegador:

```bash
PODCAST_REAL_TEST=1 PLAYWRIGHT_CHROMIUM_EXECUTABLE=/caminho/chrome node --env-file-if-exists=.env node_modules/vitest/vitest.mjs run --maxWorkers=1 src/test/podcast-real.test.ts
```

O episódio criado no estúdio é salvo automaticamente. O reprodutor permite pausar,
continuar, voltar e avançar entre trechos, além de navegar pelo roteiro segmentado.
**Baixar áudio completo** prepara os trechos restantes e reúne o WAV no navegador;
o download pode ser cancelado e os trechos já salvos são reaproveitados. A biblioteca
permite buscar episódios pelo título. O roteiro também pode ser copiado e impresso
ou salvo em PDF pelo diálogo de impressão do dispositivo.

Se o provedor estiver limitado ou indisponível e o dispositivo tiver uma voz instalada,
o estúdio oferece **Ouvir com voz do dispositivo**. Essa alternativa não faz novas
chamadas de IA. A velocidade pode ser ajustada durante a reprodução; a navegação por
vozes locais aplica a nova velocidade às falas seguintes.

## Administração

O painel fica em **Administração** no menu da conta autorizada (`/app/admin`). Configure `ADMIN_EMAILS` no ambiente do servidor com os e-mails verificados autorizados, separados por vírgula, e reinicie o servidor. A configuração não deve usar prefixo `VITE_`. Não há administrador padrão; editar o perfil ou metadados de uma conta não concede acesso.

O painel reúne contas com busca e filtros, presença recente, banimento por duração, desbloqueio, encerramento de sessões, edição de nome/objetivo, exclusão de contas, indicadores de uso, feedback, consulta dos registros de estudo e download dos arquivos originais. Exportações administrativas em JSON incluem perfil e registros; os arquivos binários podem ser baixados individualmente. Senhas, hashes de senha, códigos de recuperação, tokens e chaves do servidor não são retornados.

“Online” significa uma atividade nos últimos 90 segundos, enviada a cada 30 segundos enquanto a aplicação está visível. O painel atualiza os indicadores a cada 15 segundos. Contas antigas do SQLite mantêm a data de criação desconhecida, porque ela não era registrada. A demonstração não consulta administração nem envia presença.

SQLite aplica a migração aditiva [0009_admin.sql](./supabase/migrations/sqlite/0009_admin.sql) automaticamente. Para Supabase, configure também `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SERVICE_ROLE_KEY` **somente no servidor**, e aplique [202612030002_admin.sql](./supabase/migrations/202612030002_admin.sql) antes de habilitar o painel. As RPCs administrativas só podem ser chamadas pela service role; regras adicionais de RLS bloqueiam usuários banidos e sessões revogadas. Mudanças em `ADMIN_EMAILS` autorizam ou removem administradores sem alterar dados de contas.

Ações sensíveis exigem motivo; exclusões exigem digitar `APAGAR`. A própria conta administrativa e os demais administradores são protegidos contra alterações e exclusão pelo painel. Consultas individuais, downloads, exportações e tentativas de alteração são auditadas. A auditoria mantém IDs de responsáveis/alvos e o motivo, mesmo após exclusão de uma conta. Ao excluir contas, arquivos já removidos não são recuperados se uma etapa posterior falhar; conclua ou cancele processamentos de vídeo antes de excluir no modo local.
