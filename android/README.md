# StudyMind para Android

Aplicativo Android híbrido com WebView, sem barra de navegador, tela de endereço ou página de apresentação. Abre na tela de boas-vindas do aplicativo e, com sessão ativa, diretamente no painel. Requer Android 8+ e backend HTTPS acessível pelo aparelho. A interface ainda é carregada do servidor; não é uma reescrita em componentes nativos nem uma interface empacotada offline.

O servidor continua executando TanStack Start, autenticação, Repo, SQLite e IA opcional. O APK não executa Node nem contém um banco SQLite independente no celular. Sem servidor publicado, não há acesso às contas reais. `localhost` no telefone não aponta para seu computador. Publique seguindo o [README principal](../README.md#backend-local-padrão), com volume persistente e HTTPS.

## Ícone instalado

O APK inclui o cérebro da identidade StudyMind, em traço escuro sobre fundo verde. O ícone é empacotado no aplicativo e aparece no launcher após a instalação, sem depender do carregamento do site. Há recursos adaptativos para Android 8+, ícone redondo e camada monocromática para ícones temáticos no Android 13+; nesse último caso, o sistema escolhe as cores.

Mudanças no ícone exigem gerar e instalar um novo APK. Atualizar somente o site não altera o ícone de um aplicativo já instalado. Para atualizar sem remover o app, use um APK com a mesma assinatura e código de versão superior.

## Gerar APK no GitHub

Envie o projeto ao seu repositório e abra **Actions → Android APK → Run workflow**. Informe a origem HTTPS no campo `server_url`. Para builds de push/PR, configure a variável do repositório `STUDYMIND_SERVER_URL`; sem endereço válido, a compilação falha. O usuário final nunca precisa configurar endereços. O fluxo executa lint Android e gera o artefato **StudyMind-Android-debug**, contendo `app-debug.apk`. Baixe e extraia o ZIP no computador, transfira o APK ao telefone e autorize a instalação por esse aplicativo de arquivos. O fluxo não publica na Play Store.

## Gerar localmente

Requer JDK 17, Android SDK Platform 35, Build Tools e Gradle 8.11.1. Configure `ANDROID_HOME` ou `sdk.dir` no arquivo local `local.properties` (não versionado).

```bash
cd android
gradle -PstudyMindServerUrl=https://estudos.seudominio.com lintDebug assembleDebug
```

O APK fica em `app/build/outputs/apk/debug/app-debug.apk`. Para criar um Gradle Wrapper local com o Gradle instalado, execute `gradle wrapper --gradle-version 8.11.1`. Depois é possível abrir esta pasta no Android Studio e executar no emulador ou celular.

## Recuperação da abertura (1.0.4)

A versão 1.0.4 (código 5) evita reutilizar o cache HTTP antigo do WebView. Se a página não terminar de inicializar em 25 segundos, tenta uma única recarga limpando apenas o cache, sem remover cookies ou armazenamento da conta. Se a tentativa também falhar, mostra controles para tentar novamente, abrir o site no navegador ou atualizar o provedor WebView pela Play Store. Erros HTTP da página principal e encerramento do renderizador também recebem uma tela de recuperação.

Esta proteção roda no Android, inclusive quando o JavaScript da plataforma não inicializa. É necessário gerar e instalar o novo APK; publicar apenas o site não altera o código nativo já instalado. Não é preciso apagar os dados do aplicativo. A compatibilidade com um WebView desatualizado depende da atualização desse componente no aparelho.

## Escopo e validação no aparelho

A versão 1.0.3 (código 4) declara a permissão `CAMERA` no Android e solicita a autorização do sistema ao abrir a câmera no assistente. Assim, a câmera também fica disponível nas permissões do aplicativo. O WebView libera apenas vídeo para a origem HTTPS configurada, após autorização do Android; pedidos de outras origens e de microfone são recusados. Solicitações pendentes são descartadas ao navegar, cancelar ou destruir a tela. Atualizar apenas o site não corrige a permissão de um APK anterior: é necessário instalar este novo APK.

Após instalar, abra o assistente, toque em **Câmera** e permita o acesso durante o uso. Confira também **Configurações → Aplicativos → StudyMind AI → Permissões → Câmera**. Valide no aparelho a prévia, captura, confirmação, cancelamento e recusa da permissão. Builds de desenvolvimento podem ter assinaturas diferentes: se o Android recusar a atualização por conflito de assinatura, preserve dados locais não sincronizados antes de remover a instalação anterior. As contas e dados no servidor permanecem disponíveis após novo login.

`CameraPermissionTest` verifica a declaração da permissão e a recusa de origens externas/microfone; execute com `connectedDebugAndroidTest` em emulador/aparelho. O workflow também compila esses testes, mas não os executa sem um dispositivo.

A versão 1.0.2 desenha o fundo do aplicativo atrás das barras de status e navegação, inclusive no Android 15, mantendo os controles afastados das barras e dos recortes de tela. A correção é nativa: atualizar o site não altera um APK instalado. Gere e instale o APK 1.0.2 (código de versão 3) para recebê-la; o APK 1.0.1 antigo não contém essa alteração.

A abertura nativa do Android 12+ também usa fundo escuro, antes de o WebView carregar. O APK 1.0.2 disponibilizado aqui tem uma assinatura de desenvolvimento diferente do APK 1.0.1. Para substituir essa instalação antiga, remova-a antes de instalar a nova versão; isso apaga a sessão e o cache locais, mas não as contas e os dados armazenados no servidor. Não remova o app se precisar preservar dados locais ainda não sincronizados.

O teste instrumentado `SystemBarsTest` verifica a geometria da janela e os pixels das duas barras em uma captura de tela real do emulador. Execute `gradle -PstudyMindServerUrl=https://estudos.seudominio.com connectedDebugAndroidTest` com emulador ou aparelho conectado.

- Login por e-mail/senha, telas existentes, navegação Voltar e seleção de arquivos usam a instalação web. Cookies de sessão permanecem privados no WebView.
- Links de outras origens abrem em aplicativos externos. OAuth Google e recuperação por link externo não têm integração de retorno ao aplicativo nesta versão; use e-mail/senha e o código de recuperação do backend local.
- HTTPS é obrigatório. Nenhuma chave de IA ou credencial de servidor deve entrar no projeto Android.
- Teste cadastro, login, reinício do aplicativo, seleção de PDF, rotação, Voltar, erro de rede e reconexão no aparelho antes de distribuir. Downloads gerados por URLs `blob:` e notificações em segundo plano não têm integração nativa nesta versão.
- Este APK é de desenvolvimento. Distribuição pela Play Store exige assinatura release com chave privada, revisão dos requisitos atuais da loja e testes em dispositivos. Não versione chaves de assinatura.

As versões de build seguem a [compatibilidade do AGP 8.9](https://developer.android.com/build/releases/agp-8-9-0-release-notes). A integração usa as APIs oficiais de [WebView](https://developer.android.com/develop/ui/views/layout/webapps/webview).
