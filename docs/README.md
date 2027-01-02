# GestorPro — documentação do projeto

Este diretório reúne as instruções de execução, o estado atual do projeto e as
especificações de arquitetura. Leia primeiro [AGENTS.md](./AGENTS.md) e
[PENDENCIAS.md](./PENDENCIAS.md) ao iniciar uma tarefa.

## Produto e arquitetura

GestorPro é um SaaS multi-tenant para oficinas. O fluxo principal conecta clientes,
veículos, orçamentos e ordens de serviço; os documentos preservam snapshots, usam
numeração por empresa e armazenam valores monetários em centavos.

O frontend é React 19 + Vite + TypeScript. A migração em andamento faz o frontend
usar diretamente Supabase Auth, PostgreSQL com RLS e Storage privado. O backend
Express/Prisma permanece no repositório como legado e não deve ser considerado
desativado até a migração de dados, configuração externa e corte de produção serem
validados.

Especificações e implementação:

- [Arquitetura — o que está no ar](./ARQUITETURA.md)
- [Especificação da migração para Supabase](./superpowers/specs/2026-08-28-supabase-auth-data-migration-design.md)
- [Plano de implementação](./superpowers/plans/2026-12-07-supabase-auth-data-migration.md)
- [Runbook de provisionamento e migração](./runbooks/supabase-provisioning-and-migration.md)
- [Backlog legado](../BACKLOG.md)
- [Deploy Vercel do frontend Supabase](../DEPLOY.md)
- [Fluxo de aceite de convite por e-mail](./superpowers/specs/2026-12-11-supabase-invite-acceptance-flow-design.md)
- [Fluxo de recuperação de senha](./superpowers/specs/2026-12-21-supabase-password-recovery-design.md)

## Estado desta cópia local — 2027-01-01

Correção local mais recente (2026-12-29): as telas de equipe, OS, orçamentos e
financeiro usam a identidade do tenant autenticado/selecionado, e mensagens de
OS e orçamento acompanham essa identidade. A auditoria também corrigiu os
cabeçalhos e rodapés de documentos impressos: logo e contatos vêm do registro da
empresa selecionada, sem tenant o fallback é GestorPro, e nenhum dado de outra
empresa é reutilizado. Na validação frontend desta revisão, os quatro testes
direcionados passaram (26/26) e a suíte completa passou com valores públicos
fictícios somente no processo (39 arquivos/172 testes), no worktree completo da
execução anterior — esse resultado não representa validação do índice isolado.
Na validação do snapshot staged isolado antes do commit,
`npx tsc -b --pretty false` passou e os quatro arquivos direcionados de
identidade passaram com 24/24 testes. A suíte completa, lint e build não foram
repetidos nesse snapshot. O build anterior avisou que um chunk excede 500 kB;
lint anterior terminou sem erros e com sete
avisos React. Edge Functions e contratos SQL não foram reexecutados nesta
revisão. A suíte backend e pgTAP não foram executados porque o harness backend
aplica migrations. A migration de ciclo de vida e a reconciliação histórica de
`TeamMember.profile_id` seguem bloqueadas; evidências atuais estão em
[PENDENCIAS.md](./PENDENCIAS.md).

O checkout independente está em `gestorpro-github`, branch `main`. A entrega
seletiva foi commitada como `1f2dc1a8df4ca7881dbb6bf0dd9c600349a815db`, com a
mensagem `fix: implement dynamic company identity`: exatamente 13 arquivos,
654 inserções e 30 remoções. Após o commit, o índice ficou sem arquivos staged;
as alterações unstaged e untracked foram preservadas, incluindo
`frontend/src/lib/services/team.ts`, que não entrou no commit. Não houve push,
deploy nem alteração remota.

Em 2027-01-01, o worktree recebeu uma revisão local de concorrência e acesso para
convites. A arquitetura reserva o responsável por token antes de Auth, usa uma
transação PostgreSQL para perfil, vínculo e consumo da reserva, e não resolve o
tenant de um staff sem vínculo ativo na mesma empresa. O envio Auth continua fora
da transação. Como Supabase Auth não oferece exclusão condicional ligada ao token
da operação, o fluxo não exclui identidades automaticamente. Se Auth criou uma
identidade, mas o perfil/vínculo não foi confirmado, ela permanece sem perfil e
sem acesso ao tenant; a reserva fica marcada para reconciliação administrativa.
O fluxo não relata sucesso sem confirmar a transação e não revela e-mail, token
ou dados internos nos logs/respostas. Esses arquivos continuam apenas no
worktree local.

O evento Auth `PASSWORD_RECOVERY` atualiza o contexto com a sessão recebida,
limpa estado de usuário anterior quando não há sessão ou a identidade mudou, e
não inicia o provisionamento normal de empresa nem redireciona para o app antes
da tela `ResetPassword` concluir o fluxo. Os demais eventos Auth mantêm o
comportamento normal.

Validações reproduzidas nesta etapa: `invitation_security.test.sql` passou 33/33
e `team_member_access.test.sql` passou 18/18 em PostgreSQL local descartável;
`invitation-concurrency.test.mjs` passou 2/2 com conexões independentes. O
Vitest passou 39 arquivos/180 testes; TypeScript e build frontend passaram; os
testes Node Auth/Edge passaram 51/51; contratos estáticos passaram 15/15; e a
suíte backend passou 95/95 em PostgreSQL descartável. A instalação limpa do
monorepo com `npm ci`, a instalação Vercel em `frontend/` com
`npm install --workspaces=false` e `npm ci --workspaces=false`, e o build Vite
após instalação limpa passaram. A versão inicial de `frontend/package-lock.json`
falhava no install da Vercel por não refletir o manifest; o lock foi atualizado
localmente e os comandos foram repetidos com ele. `git diff --check` e
`git diff --cached --check` passaram.

O PostgreSQL 17 de testes foi criado para esta validação, isolado sem portas,
volume persistente ou rede externa; o PostgreSQL 16 do harness backend foi outro
container temporário com bind somente em `127.0.0.1`. Nenhum container
preexistente foi utilizado. O bootstrap local veio das definições relevantes de
`supabase/schema_bruno_lavacar.sql`, com shim temporário para objetos de
Supabase Storage que a imagem PostgreSQL vanilla não fornece; isso não valida o
schema hospedado. Nenhuma migration Supabase foi aplicada; o harness backend
executou as migrations Prisma locais apenas no schema `teste` do PostgreSQL
descartável separado. A migration
`../supabase/migrations/20261224015448_admin_lifecycle_and_team_access.sql`
continua bloqueada, e a compatibilidade do schema remoto não foi consultada nem
validada.

O frontend não usa `/api`; [api/index.ts](../api/index.ts) e o Express são
legado. A recomendação local para Vercel é Root Directory `frontend/`, preset
Vite, Install Command `npm run vercel-install`, Build Command
`npm run vercel-build`, Output Directory `dist`, e inclusão de arquivos fora do
Root Directory habilitada, pois o `xlsx` instalado é
`file:../vendor/xlsx-0.20.3.tgz`. As variáveis de build são
`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (sem registrar valores). O
`vercel.json` da raiz ainda descreve o deploy legado com a API Express; o painel
Vercel e a branch de produção não foram consultados, então essa configuração
recomendada ainda precisa ser confirmada antes de publicar.

Os registros de deployments, configurações hospedadas e convites reais abaixo
são históricos de verificações anteriores, não foram revalidados nesta revisão
e não devem ser tratados como confirmação do estado remoto atual. A identidade
do SUPER_ADMIN e as configurações Auth/Resend continuam pendentes de validação
autorizada no Supabase.

O frontend já não depende das rotas Express; o backend permanece no repositório
somente como legado até a migração de dados e o rollback seguro serem validados.
As Edge Functions `upload-file` e `invite-staff` já estão publicadas no projeto
Supabase de produção. O preflight CORS e a inicialização do runtime foram
verificados; falta repetir upload e convite pelo app com uma sessão autenticada.
Foi implementada e publicada a função `invite-admin`: somente um perfil
`platform_admin` autenticado pode convidar um administrador para uma empresa
existente. O servidor define o perfil como `company_admin` e vincula o `company_id`
selecionado; o cliente não pode escolher papel nem conceder privilégios de
desenvolvedor. A função foi confirmada ativa no projeto de produção com
verificação JWT habilitada; falta validar um convite real autenticado.
O caminho `/admin` passou a usar um console global independente, com navegação
própria, cadastro/listagem/edição de empresas, situação operacional, arquivamento
sem apagar dados e páginas de administradores/convites. A operação empresarial
usa um layout separado e carrega a identidade da empresa escolhida; a identidade
e o papel `platform_admin` permanecem no perfil autenticado. O perfil principal
em produção exibe “Dilney Santos” e não está vinculado a uma empresa. A migration local
adiciona razão/nome fantasia, estado e arquivamento, e faz o helper RLS bloquear
empresas que não estejam ativas. A migration de ciclo de vida foi aplicada em
produção, com colunas, trigger, índice de CNPJ normalizado e registro de histórico
confirmados. `platform-directory` também foi publicada com verificação JWT
habilitada. O smoke test autenticado de cadastro, convite, acesso empresarial e
isolamento entre empresas ainda está pendente.
O fluxo de convite agora gera callback validado por ambiente e tem a rota
`/aceitar-convite`, que exige ação explícita antes de consumir o token e permite
cadastrar a senha inicial. O Site URL e os três redirects locais/produção foram
configurados em Auth no Supabase. O template customizado com `TokenHash` segue
pendente porque o projeto Free não permite editar templates sem configurar SMTP;
até aplicar o template, o email padrão pode continuar vulnerável a scanners.
O template versionado local já contém o assunto e a mensagem em português do
Brasil, com codificação UTF-8 e o fluxo seguro com `TokenHash`. Após salvar a
senha de convite, a tela leva ao login com o e-mail recebido do usuário
convidado, sem reaproveitar a sessão do administrador nem o autofill salvo para
o administrador. A página de senha usa o cartão escuro do padrão visual do app.
O template hospedado ainda depende de SMTP próprio ou habilitação de edição no
Supabase; por isso, a tradução local ainda não muda os e-mails de produção.
O layout operacional agora exibe a logo cadastrada pela empresa (inclusive URL
assinada do Storage) e usa `frontend/public/images/logo-menor.png` como fallback
Lavacar quando a empresa não tem logo ou o carregamento falha. O HTML local do
convite foi atualizado com o texto pt-BR solicitado e mantém `RedirectTo`,
`TokenHash` e `type=invite`; o envio segue usando `auth.admin.inviteUserByEmail()`
nas Edge Functions `invite-staff` e `invite-admin`. A página hospedada do
template foi aberta, mas os campos de edição não apareceram nesta sessão; não
houve mudança no Auth de produção e o e-mail real continua dependendo da
atualização do template no Dashboard.
O login agora oferece “Esqueci minha senha”, com solicitação neutra e rotas
públicas `/recuperar-senha` e `/redefinir-senha`. A troca exige uma sessão de
recuperação válida, senha de pelo menos oito caracteres e confirmação; depois
encerra a sessão local e retorna ao login. Login, aceite de convite e redefinição
permitem mostrar/ocultar os campos de senha. Os redirects locais estão no
`supabase/config.jsonc`. Antes de enviar um link real, confirme em Supabase Auth
URL Configuration a URL exata
`https://gestorpro-green.vercel.app/redefinir-senha`; a sessão de dashboard
disponível não permitiu verificar a allowlist remota. A rota Vercel responde
HTTP 200, mas isso não valida a entrega nem o consumo de um e-mail real.
O RLS foi habilitado em todas as 13 tabelas do schema `public` em produção, com
políticas multiempresa e privilégios alinhados ao schema do app. O Security
Advisor não aponta mais tabelas públicas sem RLS; a matriz por usuário/papel
continua pendente de validação funcional antes do corte.
O deploy completo de produção não deve ser considerado concluído antes do smoke
test de Preview e do cutover externo.

Na auditoria de deployments de 2026-12-26, os redeploys de produção e Preview
continuam associados ao SHA `e222a6627562ecea0e317ca887c0e39bb3a5a494`. O domínio
`gestorpro-dun.vercel.app` está no redeploy de produção atual e ainda entrega o
título antigo da Bruno Lava Car. A Vercel já lista `VITE_SUPABASE_URL` e
`VITE_SUPABASE_ANON_KEY` nos ambientes Preview e Production, mas essas variáveis
só serão incorporadas ao bundle de um deployment criado a partir de um commit.
O commit local seletivo da identidade foi concluído em 2026-12-31; não houve
push, deploy nem alteração remota, e a publicação continua pendente.
Em 2026-12-21, a página de login da Vercel respondeu HTTP 200, mas a conexão com
`xnjtjnundjrginwqmaxa.supabase.co` chegou a falhar com DNS
`NXDOMAIN`/`ERR_NAME_NOT_RESOLVED`. Na verificação posterior, o DNS voltou a
resolver e o endpoint Auth respondeu HTTP 200 usando a chave pública no bundle
de produção. O projeto está novamente acessível; falta validar o login com uma
conta de equipe.

O console de administradores permite convidar um `company_admin`, editar nome e
empresa, e ativar/desativar contas sem expor controles de papel ao navegador.
`profiles.is_active` bloqueia o papel RLS e a resolução de tenant mesmo quando
uma sessão Auth antiga ainda existe. Responsáveis operacionais podem manter um
e-mail opcional; o convite só pode ser solicitado pelo formulário de um
responsável já salvo e o servidor exige o `team_member_id` persistido. Quando o
responsável tem e-mail cadastrado, o endereço do convite deve corresponder após
normalização; quando não tem, o administrador informa um endereço válido. A
relação com o perfil Supabase usa uma chave composta que exige a mesma empresa.
Cargos da equipe são editáveis e
podem ser personalizados. Desativar o membro bloqueia role e tenant para o staff
vinculado; excluir seu registro desativa o perfil Auth. A
tela pública de login usa a
identidade GestorPro compartilhada visualmente com o console da plataforma; o
layout empresarial carrega a identidade do tenant após a autenticação.

Na revisão de identidade multiempresa, o vínculo empresarial inválido passou a
ser bloqueado antes do dashboard. O upload de logomarca valida magic bytes, MIME,
extensão e limite de 10 MiB; logos são armazenadas por `company_id` e o valor
persistido é `logo_storage_key`. Convites consultam nome e logo da empresa no
servidor e enviam esses dados como metadata confiável ao template Auth, que usa
`{{ .ConfirmationURL }}`. O fallback visual de empresa é neutro.

Na auditoria de 2026-12-26, a URL da Vercel respondeu HTTP 200 e renderizou a
tela de login, mas ainda servia um deployment antigo (HTML com título e bundle
anteriores à identidade Gestor Pro). O build local atual foi concluído com
sucesso, atualiza o título institucional, as telas públicas de recuperação e o
nome do dashboard a partir da empresa ativa. A publicação da versão corrigida
permanece pendente por restrição desta etapa; não houve deploy nem alteração
externa.

Na investigação de 2026-12-26, o Preview mais recente foi reproduzido com o
bundle publicado e confirmou que as variáveis `VITE_SUPABASE_URL` e
`VITE_SUPABASE_ANON_KEY` não foram injetadas no build. O cliente Supabase lançava
essa exceção durante o import de `App`, antes da montagem do React, deixando o
`#root` vazio. O frontend agora carrega `App` de forma assíncrona e usa
`StartupErrorBoundary` para exibir o diagnóstico em vez de uma tela branca. A
correção funcional ainda exige cadastrar as duas variáveis públicas no ambiente
Preview/Production da Vercel; nenhuma variável, credencial ou deployment foi
alterado nesta execução.

Na correção de recuperação de senha de 2026-12-26, os links públicos passaram a
usar contraste branco com foco visível, o callback exige um marcador de
recuperação e uma sessão Supabase válida antes de exibir o formulário, e o
endereço da sessão recuperada é levado ao login depois da troca. O template
local `supabase/templates/recovery.html` e a configuração
`auth.email.template.recovery` foram preparados em pt-BR com
`{{ .ConfirmationURL }}`. A aplicação no projeto Supabase hospedado ainda
depende da página Email Templates e a entrega real não foi executada nesta
sessão.

Em 2026-12-26, o Preview foi publicado em
`https://gestorpro-6lociaa8w-dilneysantosdeveloper-9816s-projects.vercel.app`
com `npx vercel deploy frontend --project gestorpro --environment preview --yes`.
O build remoto ficou `Ready` e não houve promoção para produção. A proteção
Vercel Authentication exigiu bypass autenticado para validar o HTML; ainda falta
realizar o smoke test funcional com contas reais e revogar o bypass de automação
após a validação.

Essas alterações estão no workspace, ainda não publicadas no Supabase. A migration
`20261224015448_admin_lifecycle_and_team_access.sql` e as mudanças em
`platform-directory`, `invite-staff`, `invite-admin` e `upload-file` precisam de
revisão e implantação. Reenvio de convite expirado e revogação do token pendente
não estão implementados; desativar um perfil bloqueia o acesso ao app, mas não
invalida o link Auth já enviado.

### Identidade institucional e acesso (auditoria local de 2026-12-29)

- A identidade institucional efetiva é a conta Auth canônica
  `dilneysantos.developer@gmail.com`, com perfil `platform_admin` e
  `profiles.is_active IS TRUE`. A autorização é revalidada no banco, nas Edge
  Functions e no backend Express legado; o papel salvo sozinho não concede
  acesso institucional.
- `invite-admin` é reservado à identidade institucional e cria somente
  administradores de uma empresa resolvida no servidor. `invite-staff` aceita
  somente `company_admin` ativo e deriva o tenant do perfil autenticado. O
  cliente não escolhe papel nem empresa de destino.
- A proteção SQL correspondente está preparada na migration
  `../supabase/migrations/20261227_canonical_platform_admin_identity.sql` e no
  schema bootstrap, mas não foi aplicada nesta etapa. Portanto, a garantia
  efetiva em produção e o estado dos perfis remotos ainda dependem de revisão,
  execução autorizada e validação no Supabase.
- A implementação local também cobre a identidade GestorPro no favicon e
  convites institucionais, e o callback de recuperação com code, token hash ou
  evento `PASSWORD_RECOVERY`. E-mail real, allowlist de redirects e template
  hospedado não foram alterados nem validados nesta etapa.

### Convites vinculados à equipe e dependências de schema

- O convite de acesso a staff parte do formulário de responsável: a tela salva
  primeiro o responsável e usa o `id`, nome e e-mail retornados pela gravação.
  Não há formulário de convite avulso. `team_member_id` é obrigatório também
  na Edge Function; ela deriva a empresa do perfil `company_admin` autenticado,
  rejeita `company_id` enviado pelo cliente e valida empresa, atividade, vínculo
  anterior e e-mail normalizado. `platform_admin` não pode usar esse fluxo.
- A função não exclui automaticamente identidades Auth, inclusive identidades
  preexistentes. Se a identidade Auth for criada, mas perfil e vínculo não forem
  confirmados, ela permanece sem perfil/vínculo de tenant e sem acesso aos dados
  da empresa; a operação é registrada para reconciliação administrativa. A
  exclusão de responsável só informa sucesso quando o Supabase retorna a linha
  excluída.
- A compatibilidade local foi verificada com Vitest direcionado (14/14), testes
  locais do handler Edge (23/23), contrato estático do schema (9/9) e TypeScript
  do frontend e checagem TypeScript estrita do handler/testes Edge. Deno não
  está instalado, então a execução usou Node; nenhum teste aplicou migration
  nem acessou banco remoto.
- A migration
  `../supabase/migrations/20261224015448_admin_lifecycle_and_team_access.sql`
  permanece não aplicada. Ela adiciona `profiles.is_active` sem default, aborta
  se houver estado `NULL` e só depois configura `DEFAULT true` para novos
  registros e `NOT NULL`, preservando os valores existentes conhecidos. Em
  tabela populada sem estado histórico reconciliado, o gate deve falhar. A
  liberação ainda depende de inventário autorizado somente leitura, reconciliação
  aprovada de perfis/vínculos por empresa e validação das constraints; testes
  locais não confirmam schema ou comportamento remoto.

## Regras de dados

- `company_id`, papel e autoria são confiados ao perfil verificado no Supabase e
  às políticas/funções do banco; a interface não é fronteira de autorização.
- Papéis: `platform_admin`, `company_admin` e `staff`. A equipe só pode criar e
  consultar as próprias OS.
- Valores persistidos são inteiros em centavos (`*_cents`); totais são recalculados
  no banco.
- A conversão aprovada de orçamento em OS é transacional e irreversível.
- Buckets são privados; a aplicação persiste caminhos estáveis de Storage e gera
  URLs assinadas temporárias.
- `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` são configurações públicas do
  cliente. Nunca adicionar `service_role`, senha de banco ou segredo de servidor a
  variáveis `VITE_*`.

## Desenvolvimento e validação

Use Node compatível com os manifests e instale dependências na raiz do workspace.
Para alterações do frontend, execute dentro de `frontend/`:

```bash
npm test
npx tsc -b --pretty false
npm run lint
npm run build
```

O SQL de `supabase/schema_bruno_lavacar.sql` é um bootstrap para o SQL Editor,
não uma migration incremental segura para um banco com dados existentes. Revise
e faça backup antes de aplicá-lo. A validação PGlite não substitui pgTAP em um
ambiente Supabase/PostgreSQL de staging.

## Fechamento de trabalho

Ao concluir uma tarefa, atualize [PENDENCIAS.md](./PENDENCIAS.md) com o que foi
implementado, validações executadas, limitações e configurações que ainda dependem
do painel Supabase ou da Vercel.
