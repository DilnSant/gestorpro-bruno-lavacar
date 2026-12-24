# Checklist de migração e deploy

Atualizado em: 2026-12-23

Este checklist acompanha a especificação
[2026-08-28-supabase-auth-data-migration-design.md](./superpowers/specs/2026-08-28-supabase-auth-data-migration-design.md)
e o plano
[2026-12-07-supabase-auth-data-migration.md](./superpowers/plans/2026-12-07-supabase-auth-data-migration.md).
Os estados só devem ser avançados com validação registrada.

## Migração do frontend e dados

- [x] Task 1 — cliente Supabase tipado e variáveis públicas.
- [x] Task 2 — schema SQL, perfis, funções base e RLS inicial.
- [x] Task 3 — sessão Supabase Auth, perfil confiável e rotas por papel.
- [x] Task 4 — serviços e telas de clientes, veículos e catálogo.
- [x] Task 5 — OS via RPC transacional; autoria, itens, totais e acesso próprio de staff. Validado com testes Vitest, TypeScript, contrato SQL e PGlite.
- [x] Task 6 — orçamentos e conversão transacional. Testes de serviço/tela, contrato SQL e conversão validada em PGlite.
- [x] Task 7 — administração, equipe, notas, relatórios e convite seguro de staff. Testes de serviços/telas e convite passaram.
- [x] Task 8 — uploads, logos e anexos em Storage privado; migração idempotente de arquivos legados. Testes de serviço/tela, Edge Function, contrato SQL e autorização Storage em PGlite passaram.
- [ ] Task 9 — provisionamento e mapeamento implementados localmente; executar o dry-run/aplicação de perfis somente em staging sanitizado e concluir a validação de dados.
- [ ] Task 10 — frontend desacoplado do Express e instruções Vercel atualizadas;
  falta smoke test no deployment Preview.
- [ ] Task 11 — corte operacional e revisão de segurança em staging/produção.

## Itens do backlog anterior ainda relevantes

- [ ] Decidir se uma identidade pode pertencer a mais de uma oficina; não introduzir Membership sem decisão de produto.
- [ ] Revisar padronização dos timestamps legados (`snake_case` versus `camelCase`).
- [ ] Avaliar soft delete para clientes, OS e orçamentos.
- [ ] Confirmar se autoria de orçamento é requisito além de `ServiceOrder.created_by_id`.
- [ ] Revisar o vínculo polimórfico `Note.related_id`.
- [ ] Configurar e validar recuperação de senha por e-mail no Supabase Auth.

## Convite de acesso da equipe

- [x] Implementar a rota `/aceitar-convite` com validação manual do convite,
  formulário de senha inicial e mensagens para token inválido/expirado.
- [x] Validar a origem no handler e enviar `redirectTo` explícito para os
  callbacks local e de produção.
- [x] Corrigir Auth Site URL e Redirect URLs no Supabase de produção para
  `https://gestorpro-green.vercel.app` e os callbacks locais `:5173`.
- [ ] Configurar SMTP próprio ou habilitar edição de templates no plano; então
  aplicar o assunto e `supabase/templates/invite.html` em português do Brasil
  ao template **Invite user**. O painel Free atual bloqueia edição sem SMTP.
  O arquivo local usa `TokenHash`, então o link no template hospedado deve
  manter essa variável para evitar consumo por scanners.
- [x] Publicar o frontend com a rota nova; o callback de produção retorna HTTP
  200 e exibe a tela `Acesso à equipe`.
- [ ] Executar um convite real novo em produção, incluindo aceite e definição
  de senha, depois de configurar o template seguro com `TokenHash` e texto
  pt-BR. Confirmar também que o e-mail do convidado preenche o login e autentica
  a conta convidada.

## Convite de administrador da empresa

- [x] Adicionar ao painel `platform_admin` um formulário de convite que exige
  selecionar uma empresa existente, nome e e-mail.
- [x] Criar a Edge Function `invite-admin`: revalida JWT e perfil confiável,
  aceita apenas o origin local/de produção permitido, confirma a empresa e
  atribui no servidor exclusivamente o papel `company_admin`.
- [x] Usar o convite individual de Supabase Auth com callback `/aceitar-convite`;
  reutilizar a criação de senha existente e exibir nome/e-mail originados dos
  metadados verificados do usuário convidado.
- [x] Rejeitar e-mail já usado quando Auth retorna `email_exists` ou
  `user_already_exists`; o Auth mantém a unicidade de e-mail e impede criar uma
  segunda identidade confirmada.
- [x] Publicar `invite-admin` no projeto Supabase de produção com verificação
  JWT habilitada.
- [ ] Executar convite/aceite real e confirmar o perfil `company_admin`; SMTP e
  template hospedado em pt-BR ainda são pendências externas.
- [ ] O template pt-BR versionado existe, mas o template hospedado segue
  dependente de SMTP customizado ou habilitação de edição no plano Supabase.

## Console global do Administrador Principal

- [x] Separar `/admin` do layout operacional, com sidebar global e identidade
  derivada do perfil autenticado; empresa selecionada não altera role ou perfil.
- [x] Implementar visão geral, empresas, novo cadastro, edição, administradores,
  convites pendentes e informações de segurança/configuração da plataforma.
- [x] Implementar CNPJ obrigatório e único após normalização, com índice único
  no banco que ignora pontuação, formulário de empresa e convite do administrador
  responsável usando Supabase Auth. A migration interrompe com mensagem segura
  se encontrar CNPJs legados duplicados após normalização.
- [x] Adicionar situação `active`/`inactive`/`pending` e arquivamento lógico. A
  empresa desativada ou arquivada perde acesso aos dados operacionais via
  `private.current_company_id`; trigger impede que `company_admin` altere status
  ou arquivamento. Exclusão preserva os dados de negócio.
- [x] Aplicar `20261222230000_platform_company_lifecycle.sql` em produção e
  confirmar histórico, colunas, trigger de proteção, índice único normalizado e
  zero colisões de CNPJ no PostgreSQL remoto.
- [x] Publicar `invite-admin` e `platform-directory` em produção, verificar que
  ambas estão `ACTIVE`, com `verify_jwt=true`, e confirmar a presença dos nomes
  dos segredos runtime necessários sem ler/expor seus valores.
- [ ] Confirmar callback e entrega do e-mail com convite autenticado; o template
  de convite hospedado ainda depende de SMTP/acesso de edição.
- [ ] Fazer smoke test real com o administrador principal, segunda empresa e
  administrador convidado. Os testes locais não substituem essa confirmação.

Consulte [BACKLOG.md](../BACKLOG.md) para justificativas e o estado histórico dos
itens. A migração atual não deve apagar nem reatribuir dados históricos sem plano
e backup verificado.

## Configuração e validação externa

- [x] Atualizar o fallback da logo do layout empresarial para a marca Lavacar
  versionada, preservando a logo específica do tenant quando configurada.
- [x] Atualizar o template local `supabase/templates/invite.html` e o assunto
  em `supabase/config.jsonc` para o conteúdo pt-BR solicitado; o link seguro
  continua usando `RedirectTo` + `TokenHash` + `type=invite`.
- [ ] Aplicar/verificar o assunto e HTML no Supabase Auth hospedado. A página
  Dashboard `Authentication > Emails > Invite user` abriu, mas os campos
  editáveis não foram exibidos nesta sessão. O template local não altera o
  projeto remoto sozinho; não foi feita alteração de produção.
- [ ] Enviar convite real e validar recebimento, aceite do link, criação de
  senha e retorno ao login. Os testes locais cobrem o conteúdo/link, mas não
  comprovam o template servido nem a entrega SMTP.

  Validação local da correção visual e de conteúdo: `tests/company-logo.test.tsx`
  e `tests/invite-email-template.test.ts` passaram (3/3). O mecanismo Auth é
  `auth.admin.inviteUserByEmail()` chamado pelas Edge Functions existentes; não
  foi introduzido provedor de e-mail.

- [ ] Confirmar no Supabase de staging o bootstrap/schema atualizado e executar
  `supabase test db`/pgTAP; Docker local não foi autorizado. PGlite é evidência
  funcional local, não substitui o ambiente Supabase.
- [ ] Executar `deno test supabase/functions/upload-file/` com Deno instalado; os testes equivalentes do handler passaram com Node nativo.
- [ ] Provisionar Auth users e `public.profiles` por procedimento administrativo
  seguro, sem senhas fixas no repositório.
- [x] Confirmar variáveis de runtime das Edge Functions: `upload-file` e
  `invite-staff` inicializaram em produção com `SUPABASE_URL`, chave pública e
  chave secreta disponíveis no ambiente Supabase. Nunca expor `service_role` no
  frontend.
- [ ] Executar o dry-run do [runbook de provisionamento](./runbooks/supabase-provisioning-and-migration.md) contra cópia sanitizada, revisar a integridade e validar a aplicação dos perfis; o script não importa as tabelas de negócio.
- [ ] Confirmar `VITE_SUPABASE_URL` e chave pública nas configurações de Preview
  e Production da Vercel (valores não são registrados neste documento).
- [ ] Confirmar em Supabase Auth > URL Configuration o redirect exato
  `https://gestorpro-green.vercel.app/redefinir-senha` e executar um smoke test
  real de recuperação de senha, incluindo recebimento do e-mail, link vigente,
  gravação da nova senha e novo login. A rota Vercel responde HTTP 200, mas
  allowlist e entrega de e-mail ainda não foram verificadas nesta sessão.
- [x] Revalidar conexão Supabase de produção: após uma falha DNS `NXDOMAIN` em
  2026-12-21, o hostname voltou a resolver e `/auth/v1/settings` respondeu HTTP
  200 com a chave pública do bundle Vercel. O login real com uma conta válida
  ainda precisa de smoke test pelo usuário.
- [ ] Validar Root Directory `frontend`, build/output `dist` e fallback SPA na
  Vercel Preview.
- [ ] Executar matriz de acesso multi-tenant e por papel, incluindo Storage,
  antes do corte.
- [ ] Definir backup, transferência/checksum dos uploads, rollback seguro e
  janela de desligamento do Express antes de produção.

## Última execução registrada

- Publicação do console da plataforma (2026-12-23): migration
  `20261222230000_platform_company_lifecycle.sql` aplicada ao projeto de produção
  `xnjtjnundjrginwqmaxa`. Antes da aplicação, o dry-run listou somente essa
  migration e uma consulta read-only encontrou zero CNPJs duplicados após
  normalização. Depois, o histórico remoto, as quatro colunas de ciclo de vida,
  o trigger, o índice `company_cnpj_digits_unique` e o registro da migration
  foram confirmados no PostgreSQL. As funções `invite-admin` e
  `platform-directory` foram publicadas e aparecem `ACTIVE`, versão 1, com
  `verify_jwt=true`; os nomes dos segredos runtime esperados estão presentes.
  O perfil principal foi confirmado como `platform_admin`, sem empresa, e seu
  nome de exibição foi corrigido para “Dilney Santos” conforme o cabeçalho pedido.
  O CLI foi executado via `npm exec` (v3.8.0) com bundling por API, sem iniciar
  Docker. O teste de convite/admin autenticado e o smoke test entre duas
  empresas ainda não foram executados.
- Revalidação do console (2026-12-23): Vercel serviu HTTP 200 e o bundle de
  produção contém a identidade do console e `platform-directory`. A rota
  `/admin` sem sessão autenticada redireciona para `/login`, conforme esperado.
  A suíte frontend passou (30 arquivos/131 testes), os testes de handlers e
  contratos SQL passaram (13/13), TypeScript e build passaram. Lint terminou sem
  erros e conservou cinco avisos React; o build mantém o aviso de bundle acima
  de 500 kB. A inspeção visual autenticada e o convite real seguem pendentes.

- Convite da equipe (2026-12-22): o template local agora define assunto e corpo
  em pt-BR com UTF-8; o cartão de criação de senha usa o fundo escuro do app.
  A página obtém o e-mail do convidado da resposta verificada de `verifyOtp` ou
  da sessão Supabase, encerra a sessão local após salvar a senha e leva ao login
  preenchendo esse e-mail; o autocomplete de login fica desligado nessa
  transição. Testes focados de convite, tema, template e autenticação passaram
  (8/8); a suíte completa passou (28 arquivos/120 testes), TypeScript e build
  passaram. Lint passou com cinco avisos existentes; o build manteve o aviso de
  chunk acima de 500 kB. O dashboard de produção foi consultado: o template
  **Invite user** ainda mostra assunto/corpo padrão em inglês, com edição e
  botão de salvamento desabilitados; o painel pede SMTP customizado. Nenhuma
  configuração de produção foi alterada. O CLI Supabase não está instalado. O
  e-mail real continua dependente de SMTP próprio ou da habilitação de edição;
  o teste de ponta a ponta precisa de um convite novo em produção.

- Convite de administrador (2026-12-22): painel da plataforma, serviço do
  frontend e Edge Function `invite-admin` implementados localmente. A function
  só aceita o papel confiável `platform_admin`, exige empresa existente e cria
  perfil `company_admin` no `company_id` escolhido. Testes do handler (5/5),
  testes focados de convite/login/recuperação (17/17), suíte frontend (28
  arquivos/123 testes), TypeScript e build passaram. Lint passou com cinco
  avisos preexistentes; build mantém aviso do bundle acima de 500 kB. Nenhuma
  migration é necessária; reutiliza `profiles`, Auth e a rota de aceite. A
  publicação da function e o e-mail real dependem de operação/configuração
  externa.

- Console da plataforma (2026-12-22): `PlatformLayout` e rotas globais separados
  do `Layout` empresarial. Empresas podem ser cadastradas com CNPJ e administrador,
  editadas, acessadas, ativadas/desativadas e arquivadas sem exclusão física.
  Os dados de administrador/convite são servidos por `platform-directory`, que
  revalida `platform_admin`. Migration incremental inclui nome fantasia/razão
  social/status/deleted_at e bloqueia empresas inativas no helper RLS. Índice
  único de CNPJ normalizado protege também variações com pontuação. Testes de
  console, formulário, serviços e handlers passam localmente; migration e Edge
  Functions ainda não foram aplicadas/publicadas no Supabase.
  Validação desta entrega: frontend 30 arquivos/131 testes; handlers `invite-admin`
  e `platform-directory` mais contratos SQL 13/13; build de produção e
  `git diff --check` passaram. `npm run lint` terminou sem erros, com avisos de
  regras React em componentes existentes. O build mantém o aviso de bundle
  JavaScript acima de 500 kB. Ainda não houve teste autenticado no Supabase.

- Recuperação de senha (2026-12-21): adicionados o link “Esqueci minha senha”
  na tela de login, páginas públicas de solicitação e redefinição, validação da
  sessão Supabase, validação de senha, atualização via `updateUser`, sign-out
  local e retorno ao login. Callbacks locais `localhost:5173` e
  `127.0.0.1:5173` adicionados ao `supabase/config.jsonc`. Testes focados
  password-recovery e routes passaram (9/9); a rota de produção
  `/redefinir-senha` respondeu HTTP 200. Ainda não foi validada a allowlist
  hospedada no Supabase nem um e-mail real.

- Login Vercel (2026-12-21): `/login` responde HTTP 200 e o bundle aponta para
  `xnjtjnundjrginwqmaxa.supabase.co`, mas a consulta DNS pública retornou
  `NXDOMAIN` e o browser registrou `ERR_NAME_NOT_RESOLVED`; a falha está antes
  do Auth e não pode ser corrigida apenas no frontend. A sessão do dashboard
  Supabase está desconectada, portanto restaurar/identificar o projeto depende
  de acesso autenticado à conta. Corrigido o botão Entrar, que era transparente
  porque a regra global não delimitada `button { background: none }` sobrepunha
  os utilitários Tailwind; o erro de fetch agora recebe mensagem em português.
  Teste focado: 12/12 passou; TypeScript, lint e build passaram (cinco avisos de
  lint preexistentes e aviso de chunk acima de 500 kB).
- Verificação posterior do Auth (2026-12-21): DNS público respondeu A records
  para o hostname; `/auth/v1/settings` respondeu HTTP 200 ao usar a chave pública
  do bundle de produção. O endpoint está alcançável agora. Não foi executado
  login com credenciais de usuário; repetir o teste real no app.

- Convites (2026-12-11): a Edge Function `invite-staff` foi atualizada em
  produção para aceitar apenas os origins estáveis local/produção e passar o
  callback por `redirectTo`. Auth Site URL e três Redirect URLs foram alterados
  e relidos no painel. Template `TokenHash` criado localmente, mas não pôde ser
  aplicado no painel Free sem SMTP próprio; o smoke test real aguarda isso. O
  frontend publicado exibe a nova rota. No frontend, 26 arquivos/109 testes, TypeScript, lint
  e build passaram; o lint conserva cinco avisos preexistentes e o build conserva
  o aviso de chunk acima de 500 kB.
- Segurança RLS em produção: aplicada a migration
  `20261211230737_harden_public_table_rls.sql` às 13 tabelas do schema `public`.
  A verificação de catálogo confirmou RLS ativo em todas, sem acesso `SELECT`
  para `anon`, com políticas por empresa/papel e grants mínimos para as operações
  do app. Os cinco helpers `private.*` só podem ser executados por
  `authenticated`. O Security Advisor deixou de reportar `rls_disabled_in_public`;
  resta executar a matriz funcional por usuário/tenant e papel em staging.
- O Security Advisor ainda reporta `Leaked Password Protection Disabled` na
  configuração do Supabase Auth. É uma configuração do projeto e permanece
  pendente de revisão no painel.
- Edge Functions: `upload-file` e `invite-staff` foram publicadas no projeto
  Supabase de produção após autorização explícita. A listagem confirma ambas
  `ACTIVE`, versão 1, com `verify_jwt=true`. Os preflights `OPTIONS` retornam
  HTTP 204 com `POST, OPTIONS` e os cabeçalhos necessários. Logs confirmam boot
  do runtime; uma chamada sintética sem sessão alcançou o handler e foi rejeitada
  com `bad_jwt`, sem criar upload nem convite. Falta repetir ambos os fluxos pelo
  app com sessão autenticada.
- Diagnóstico anterior de Edge Functions: os preflights `OPTIONS` para
  `/functions/v1/upload-file` e `/functions/v1/invite-staff`, usando a URL
  configurada em `frontend/.env.local`, responderam HTTP 404 com `NOT_FOUND`.
  Isso confirmou que as duas funções estavam ausentes naquele momento.

- Task 7: 19 testes focados de serviços/telas, mais cinco testes da Edge Function
  de convite, passaram; TypeScript e lint terminaram sem erros.
- Task 8: 16 testes focados do frontend, seis testes do handler, cinco testes do
  script de migração e cinco contratos SQL passaram. O teste direcionado de
  Storage em PGlite confirmou bucket privado, isolamento entre empresas e
  restrição de escrita para `staff`.
- Task 9: sete testes de mapeamento, dois testes de segurança CLI e type-check
  dos scripts passaram. O runbook e o relatório de prontidão foram criados; o
  dry-run com banco e Supabase sanitizados não foi executado porque esse ambiente
  externo não está configurado. O script apenas audita dados e faz upsert de
  perfis; não migra linhas de negócio. A consulta de integridade foi executada
  em PGlite com 12 verificações e zero referências rejeitadas.
- Task 10 (validação local): scanner sem chamadas Express; suíte frontend
  25/25 arquivos e 104/104 testes passou; `npx tsc -b --pretty false`,
  `npm run lint`, `npm run build` e `npm run vercel-build` concluíram. `dist/index.html`
  foi confirmado. O lint manteve cinco avisos já existentes; o build mantém o
  aviso de chunk JavaScript acima de 500 kB. O smoke test Vercel Preview não foi
  executado nesta sessão (Vercel CLI indisponível e sem URL de Preview fornecida).
- `cd frontend && npx tsc -b --pretty false`, `npm run lint` e `npm run build`
  passaram. O lint reportou avisos existentes de Fast Refresh/estado em efeito;
  o build reportou aviso de chunk acima de 500 kB.
- `supabase` CLI e Deno não estão instalados; pgTAP/Edge Function oficial não
  foram executados. SQL não foi aplicado remotamente e Docker não foi iniciado.
- Task 9–11 e validações externas permanecem pendentes. Não declarar o corte de
  produção concluído sem importação validada em staging, backup verificado,
  matriz RLS e smoke test da Vercel.
