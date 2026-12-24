# Bruno Lava Car — documentação do projeto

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

- [Especificação da migração para Supabase](./superpowers/specs/2026-08-28-supabase-auth-data-migration-design.md)
- [Plano de implementação](./superpowers/plans/2026-12-07-supabase-auth-data-migration.md)
- [Runbook de provisionamento e migração](./runbooks/supabase-provisioning-and-migration.md)
- [Backlog legado](../BACKLOG.md)
- [Deploy Vercel do frontend Supabase](../DEPLOY.md)
- [Fluxo de aceite de convite por e-mail](./superpowers/specs/2026-12-11-supabase-invite-acceptance-flow-design.md)
- [Fluxo de recuperação de senha](./superpowers/specs/2026-12-21-supabase-password-recovery-design.md)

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
Em 2026-12-21, a página de login da Vercel respondeu HTTP 200, mas a conexão com
`xnjtjnundjrginwqmaxa.supabase.co` chegou a falhar com DNS
`NXDOMAIN`/`ERR_NAME_NOT_RESOLVED`. Na verificação posterior, o DNS voltou a
resolver e o endpoint Auth respondeu HTTP 200 usando a chave pública no bundle
de produção. O projeto está novamente acessível; falta validar o login com uma
conta de equipe.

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
