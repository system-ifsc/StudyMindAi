# Relatório de implementação comercial — StudyMind AI

## Resumo

Foi implementado o núcleo determinístico das regras comerciais individuais e institucionais, com valores em centavos, divisão exata de parcelas, regras de desconto, limites de piloto e validação de armazenamento. Também foi criada a página pública `/planos` com cards B2C e simulador B2B.

## Implementado

- Planos Free, Premium e Premium Plus, com limites centralizados em `src/lib/core/commercial.ts`.
- Preços mensais, anual parcelado e anual à vista.
- Desconto anual de 12 meses pelo preço de 10 e desconto adicional de 5% à vista.
- Faixas institucionais de 25, 50, 100 e 300 licenças.
- Dois meses gratuitos, limiar de R$ 8.000 e desconto B2B à vista.
- Parcelas que preservam o valor total, distribuindo os centavos restantes.
- Piloto configurável com máximo de 30 estudantes e 30 dias.
- Funções centrais para créditos de IA e limite de armazenamento.
- Página de planos e simulador local, sem cobrança.
- Testes automatizados dos exemplos B2B obrigatórios e dos cálculos B2C.

## Parcial ou pendente

- Assinaturas persistentes, pagamentos, webhooks idempotentes, contratos, organizações, licenças e painéis administrativos: dependem de decisão de modelo de dados, credenciais e gateway aprovado.
- RLS institucional, auditoria, notificações, suporte, relatórios PDF e fluxos LGPD: devem ser implementados em migrações e APIs autenticadas, após definir os papéis administrativos e política jurídica.
- Custos financeiros e documentos empresariais: foram mantidos como requisitos de planejamento, não como dados reais.

## Arquivos

- Criado `src/lib/core/commercial.ts`.
- Criada rota `src/routes/planos.tsx`.
- Adicionados testes em `src/test/core.test.ts`.
- Adicionado link de planos na página inicial.

## Configuração e segurança

Não foram adicionadas chaves, secrets, cobranças, chamadas externas ou dados fictícios de produção. O gateway deve ser escolhido e configurado somente em ambiente sandbox, com confirmação de webhook no servidor.

## Validação local

Execute `npm test -- src/test/core.test.ts`, `npm run typecheck` e `npm run build`. A página pode ser acessada em `/planos` após iniciar o servidor local.

## Checklist para publicação futura

- [ ] Aprovar preços, política de cancelamento e condições comerciais.
- [ ] Definir papéis administrativos e responsabilidades LGPD.
- [ ] Criar migrações versionadas e políticas RLS sem alterar histórico aplicado.
- [ ] Escolher gateway brasileiro e habilitar apenas sandbox inicialmente.
- [ ] Implementar organizações, licenças, contratos, pagamentos e auditoria no servidor.
- [ ] Configurar limites reais de IA, armazenamento e monitoramento.
- [ ] Validar documentos e textos jurídicos com responsáveis habilitados.
