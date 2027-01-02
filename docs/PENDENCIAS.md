# Checklist de migração e deploy

Atualizado em: 2027-01-02

## Auditoria externa, CI do frontend e arquitetura documentada — 2027-01-02

- [x] Conferência somente-leitura da Vercel: produção READY no commit
  `47d0572`, build só do frontend, domínio `gestorpro-dun.vercel.app`.
  A URL `gestorpro-green.vercel.app` de relatórios antigos serve bundle
  diferente e não é domínio deste projeto.
- [x] Backend Express/Prisma confirmado fora do ar e mantido no repositório
  por decisão do Dilney; estado registrado em `docs/ARQUITETURA.md`.
- [x] Testes do frontend herméticos: variáveis fictícias do Supabase no
  `vitest.config.mts`, sem depender de ambiente real.
- [x] CI do frontend em `.github/workflows/frontend.yml` (lint, testes e
  build em push na `main` e em pull requests).
- [ ] Inventário somente-leitura do Supabase remoto (schema, RLS, RPCs,
  Edge Functions e Auth) comparado às migrations versionadas.
- [ ] Testes autenticados controlados com duas empresas e três papéis;
  preview da Vercel usa o Supabase de produção, então exige cuidado ou
  ambiente separado.
- [ ] Code-splitting do chunk principal do frontend (acima de 500 kB).

## Correção de concorrência e atomicidade de convites — 2027-01-01

- [x] A versão local reserva cada responsável numa linha privada identificada
  por token de operação, empresa, e-mail normalizado, estado e expiração. Índices
  únicos parciais protegem responsavel e e-mail enquanto a operação está
  reservada ou em reconciliação; a reserva é protegida por locks transacionais
  ordenados e por FK composta membro/empresa. Um token só altera ou libera sua
  própria reserva. Expiração antes de iniciar Auth pode ser recuperada; depois
  de marcar intenção de Auth, a reserva vencida permanece bloqueada para
  reconciliação até que o resultado externo seja esclarecido.
- [x] A Edge Function autentica o chamador e a RPC revalida o perfil e o
  `company_id` derivado dele. Para staff, somente `company_admin` pode reservar;
  `platform_admin` é rejeitado. A transação final bloqueia e revalida responsável,
  empresa, atividade, e-mail e token; cria ou atualiza somente um perfil staff
  ativo da mesma empresa, grava o vínculo e consome a reserva na mesma transação
  PostgreSQL.
- [x] `PASSWORD_RECOVERY` restaura a identidade da sessão recebida, limpa o
  contexto anterior quando a sessão está ausente ou pertence a outra identidade,
  não dispara provisionamento normal de empresa e mantém o usuário no fluxo
  público de `ResetPassword`. Os outros eventos Auth seguem o tratamento normal.
- [x] `private.current_app_role`, `private.current_company_id` e
  `private.has_active_staff_link` falham fechados para staff sem responsável
  ativo vinculado à mesma empresa. A política de leitura do perfil e as políticas
  de tenant usam esses helpers; grants não permitem ao cliente ou `service_role`
  gravar diretamente `TeamMember.profile_id`. A FK composta e o índice único
  parcial também protegem empresa e exclusividade do vínculo.
- [x] Auth permanece uma operação externa, separada da transação PostgreSQL.
  O fluxo cria primeiro uma identidade Auth não confirmada com um marcador de
  operação em `app_metadata` e só então pede o envio do convite ao ID retornado.
  Não existe exclusão automática da identidade: uma consulta de estado seguida
  de `deleteUser` teria uma janela TOCTOU na qual o destinatário poderia
  confirmar ou usar a conta. Se a finalização não for confirmada, o fluxo
  registra a identidade para reconciliação, mantém a reserva protegida e deixa
  o Auth ID sem perfil/vínculo e sem acesso ao tenant. Uma identidade
  preexistente não é adotada; resultados Auth ambíguos também exigem
  reconciliação. A recuperação administrativa precisa verificar Auth, perfil,
  reserva e vínculo antes de decidir qualquer ação manual. Logs e respostas não
  incluem token, e-mail ou detalhes internos.
- [x] Guards locais rejeitam definições homônimas incompatíveis de índices,
  constraints, tabela de reserva e sobrecargas de RPC. A migration preserva o
  gate fail-closed de `profiles.is_active`: aborta se houver `NULL`, preserva
  estados não nulos e só define `DEFAULT true` para inserts futuros depois do
  gate. Nenhum estado remoto ou dado existente foi inventariado nesta etapa.
- [x] Revalidação local dos testes versionados (2027-01-01):
  `invitation_security.test.sql` passou 33/33 e
  `team_member_access.test.sql` passou 18/18 em PostgreSQL 17 descartável.
  `invitation-concurrency.test.mjs` passou 2/2 com conexões PostgreSQL
  independentes simultâneas. O Vitest completo passou 39 arquivos/180 testes;
  TypeScript e build de produção do frontend passaram; testes Node de Auth/Edge
  passaram 51/51; contratos estáticos do schema passaram 15/15; e a suíte
  backend passou 95/95 em PostgreSQL 16 descartável; esse harness aplicou
  migrations Prisma somente ao schema `teste` desse banco descartável. `npm ci` do monorepo,
  `npm install --workspaces=false`, `npm ci --workspaces=false` e o build Vite
  a partir de instalação limpa em `frontend/` passaram após atualizar o lock
  frontend que estava divergente do manifesto. As fixtures foram carregadas em
  banco PG17 local temporário a partir das definições relevantes do schema bootstrap,
  com shim local apenas para objetos de Supabase Storage ausentes da imagem
  PostgreSQL vanilla, sem aplicar migrations Supabase. A instância PG17 usou
  rede Docker `none`, sem portas ou volume persistente; o PG16 do backend foi
  publicado somente em `127.0.0.1` e não usou volume. Nenhum container
  preexistente foi usado. `git diff --check` e
  `git diff --cached --check` passaram.
- [x] As correções dos testes preservam os cenários existentes: IDs e vínculos
  de fixture únicos, e-mail da identidade Auth compatível com a reserva,
  conflito controlado da RPC validado por ausência de linha, estado de perfil
  após exclusão conferido por owner enquanto authenticated ainda verifica o
  ocultamento por RLS, e expiração com `created_at < expires_at`. As conexões
  independentes e a corrida concorrente real foram mantidas.
- [ ] A migration `../supabase/migrations/20261224015448_admin_lifecycle_and_team_access.sql`
  e o schema remoto continuam bloqueados/não validados. Antes de qualquer futura
  aplicação, é necessário inventariar colunas, defaults, índices, constraints,
  policies e perfis; reconciliar `profiles.is_active` e vínculos Auth/
  `TeamMember` com uma fonte aprovada; revisar os guards de bootstrap; e obter
  validação independente do schema remoto somente após autorização própria.
  Os testes locais com fixtures derivadas do bootstrap não comprovam que o
  schema remoto corresponde a essas definições. Nenhuma migration Supabase,
  consulta SQL remota, publicação, deploy, commit ou push foi executado nesta
  validação; migrations Prisma foram aplicadas apenas pelo harness backend no
  schema `teste` do PostgreSQL descartável.
- [x] A auditoria limpa local encontrou `frontend/package-lock.json` sem as
  dependências atuais `@supabase/supabase-js` e `xlsx`, e com Vitest/coverage
  4.1.11 apesar do manifesto exigir `^4.1.12`; o install Vercel limpo falhou com
  erro do Arborist durante a resolução desse lock desatualizado. O lock foi
  atualizado em uma cópia isolada e copiado ao worktree; install normal, `npm
  ci` e build frontend limpo passaram. O `package-lock.json` raiz também teve
  reflattening do grafo dos workspaces: 427 para 387 entradas, 161 adicionadas,
  201 removidas, 6 metadados alterados e só duas versões de pacote alteradas
  (`@vitest/coverage-v8` 4.1.11→4.1.12 e `xlsx` 0.18.5→0.20.3). O `npm ci` raiz
  limpo passou. A mudança do lock raiz não deve ser interpretada como atualização
  ampla de versões.
- [ ] A recomendação de deploy frontend-only é Root Directory `frontend/`,
  preset Vite, `npm run vercel-install`, `npm run vercel-build`, saída `dist`,
  variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`, e acesso do build a
  arquivos fora do root habilitado por causa de `../vendor/xlsx-0.20.3.tgz`.
  Essa decisão corresponde à ausência de chamadas `/api` no frontend e ao
  backend Express legado; o `vercel.json` da raiz ainda habilita a API. Confirmar
  Root Directory, install/build/output, Node e branch de produção no painel
  Vercel antes de push/deploy. Nenhuma configuração remota foi consultada ou
  alterada.
- [x] Veredito local dos testes corrigidos: **APROVADO** para os casos executados
  no PostgreSQL descartável e nas suítes locais; esta aprovação não libera a
  migration nem valida o schema remoto.

## Correções pós-auditoria de convites e exclusão de equipe — 2026-12-31

- [x] Removido da tela Equipe o formulário independente “Convidar acesso”. O
  único fluxo de interface salva/cria o responsável primeiro, usa o nome, e-mail
  e ID devolvidos pela persistência e só então solicita o convite.
- [x] `inviteStaff` requer `teamMemberId`; a Edge Function rejeita requisições
  sem `team_member_id`, deriva a empresa do perfil `company_admin` autenticado e
  não aceita `company_id` do cliente. Antes de convidar, confirma responsável
  existente, ID/empresa correspondentes, ativo e ainda sem perfil associado.
  `platform_admin` continua sem autorização para este fluxo.
- [x] E-mail salvo é comparado após trim/lowercase. Responsável sem e-mail pode
  receber convite para um endereço válido informado pelo administrador, sempre
  vinculado ao ID persistido; nenhum e-mail de responsável/perfil é alterado
  automaticamente.
- [x] Erros de busca, validação, convite, criação do perfil e associação têm
  etapas distintas. A estratégia antiga de exclusão compensatória Auth foi
  substituída em 2027-01-01 porque não há exclusão condicional que elimine a
  corrida com confirmação/uso da conta. Agora identidades sem vínculo ficam sem
  perfil e acesso ao tenant, com reserva para reconciliação; não são apagadas
  automaticamente. Sucesso só é retornado depois da confirmação do vínculo.
- [x] Exclusão de responsável preserva os filtros por `id` e `company_id`, pede
  a linha retornada pelo Supabase e rejeita ausência de linha; erros do Supabase
  continuam tratados pelo mapeamento explícito do serviço.
- [x] Validações de 2026-12-31 (históricas, antes da substituição da
  compensação Auth): Vitest direcionado de serviço/tela: 2 arquivos, 14/14
  testes; testes
  locais da Edge Function: 23/23; contrato estático do schema: 9/9; `frontend`
  TypeScript (`tsc -b --pretty false`) e checagem TypeScript estrita do handler
  e dos testes Edge passaram; `git diff --check` passou. O Node emitiu somente
  aviso de módulo tipado ao executar os testes da Edge Function; Deno não está
  instalado, então `deno test` não foi executado.
  Nenhuma migration, banco, Edge Function remota ou configuração hospedada foi
  acessada ou alterada.
- [ ] A compatibilidade remota do schema continua não comprovada. `CompanyContext`
  consulta `profiles.is_active`; `invite-staff`, `invite-admin`,
  `platform-directory` e `upload-file` também leem esse estado, e
  `platform-directory` o altera. O serviço de equipe consulta/grava
  `TeamMember.email` e consulta `profile_id`; a tela lê ambos e só permite
  convite quando o responsável não tem vínculo. `invite-staff` lê
  `TeamMember.email/profile_id/active` e grava `profile_id` com condição
  `IS NULL`; a migration ainda define índice único parcial, trigger de
  desativação e FK composta. Os tipos em `frontend/src/lib/database.types.ts`
  refletem esse contrato. Tudo isso depende de
  `20261224015448_admin_lifecycle_and_team_access.sql` ou de schema equivalente.
- [ ] A migration permanece bloqueada e não foi aplicada. A versão local agora
  adiciona `profiles.is_active` sem default e aborta se qualquer perfil ficar
  com `NULL`; somente depois do gate define `DEFAULT true` para inserts futuros
  e `NOT NULL`. Valores existentes não são reescritos. Se a coluna estiver
  ausente em tabela populada, o gate abortará até existir backfill reconciliado;
  se já existir com NULL, também abortará. O estado remoto não foi consultado e
  não há fonte aprovada para decidir a ativação de cada perfil.
- [ ] Para liberar revisão/aplicação futura: (1) inventariar por consulta
  autorizada e somente leitura existência, tipo, default, nulabilidade e
  constraints; (2) reconciliar cada estado de perfil com uma fonte histórica
  aprovada, sem assumir ativo por default; (3) cruzar Auth, `profiles` e
  `TeamMember` por e-mail normalizado e `company_id`, resolver órfãos, colisões
  e correspondências ambíguas e aprovar cada vínculo 1:1; (4) usar
  `TeamMember.active` somente para staff mapeado univocamente e obter decisão
  individual para perfis administrativos; (5) verificar que os dados passam o
  índice único e a FK composta e confirmar que o gate fail-closed da migration
  aceita somente estados reconciliados. Qualquer execução futura exige
  autorização própria.

## Identidade operacional por empresa e revisão de `profiles.is_active` — 2026-12-29

Nota de atualização em 2026-12-31: a migration foi revisada localmente para
usar o gate fail-closed descrito acima. Os riscos registrados a seguir sobre o
`DEFAULT true` direto descrevem a versão anterior da migration; nenhum dos
estados remotos foi consultado e a migration continua bloqueada.

- No início da revisão havia 73 caminhos pendentes, com cinco arquivos de
  dependências/artefato excluídos da proposta inicial. A separação seletiva
  descrita abaixo resultou em exatamente 13 arquivos, commitados em
  `1f2dc1a8df4ca7881dbb6bf0dd9c600349a815db`
  (`fix: implement dynamic company identity`), na branch `main`, com 654
  inserções e 30 remoções. O índice ficou
  sem arquivos staged após o commit; alterações unstaged e untracked foram
  preservadas, e `frontend/src/lib/services/team.ts` ficou fora do commit. Não
  houve push, deploy ou alteração remota.
- [x] As páginas Equipe, Ordens de Serviço, Orçamentos e Financeiro agora
  identificam a empresa pelo perfil/contexto autenticado. Mensagens de WhatsApp
  de OS e orçamentos usam o mesmo nome; `platform_admin` sem tenant conserva a
  identidade institucional GestorPro. Nenhuma consulta, autorização ou seleção
  de `company_id` foi alterada.
- [x] Testes de tela cobrem dois nomes de empresas em Equipe, Financeiro,
  Ordens de Serviço e Orçamentos, além do contexto institucional global em
  Equipe e Financeiro.
- [x] Mensagens de WhatsApp nas telas de OS e Orçamentos usam a identidade
  empresarial dinâmica; as consultas, permissões e seleção de `company_id` não
  foram alteradas.
- [x] Revisão estática da migration de ciclo de vida: `is_active` aparece pela
  primeira vez no histórico de migrations versionado em
  `20261224015448_admin_lifecycle_and_team_access.sql`. O schema bootstrap
  atual já declara a coluna, mas isso não prova o estado histórico do banco
  remoto. `TeamMember.active` é estado do vínculo operacional e não substitui
  uma ativação geral de perfil; `Company.status` também é distinto.
- [ ] Migration bloqueada para aplicação até inventário read-only do schema e
  dos estados existentes em ambiente autorizado. Se a coluna não existir, o
  `ADD COLUMN ... NOT NULL DEFAULT true` atribuirá `true` a todos os perfis
  preexistentes; isso pode reativar contas cujo estado anterior esteja em outra
  fonte. Se já existir com valores, `IF NOT EXISTS` preserva os valores atuais.
  Se a coluna existir com nulabilidade/default diferentes, `IF NOT EXISTS`
  também não corrige essas propriedades. Não foi possível provar qual cenário
  corresponde ao banco remoto.
- [ ] A migration também adiciona `TeamMember.profile_id` sem backfill. O
  helper de papel só consulta `TeamMember.active` quando encontra um vínculo
  por `profile_id`; portanto, responsáveis anteriormente inativos sem esse
  vínculo podem não transferir seu estado para `profiles.is_active`. Antes de
  aplicar, auditar correspondências Auth/profile/e-mail por empresa, colisões e
  órfãos; só vincular pares unívocos aprovados e copiar `TeamMember.active` para
  perfis staff correspondentes. Não existe fonte equivalente comprovada para
  ativação de company_admin/platform_admin.
- SQL recomendado (somente proposta; não executado). Este gate falha e faz
  rollback se houver perfil sem valor confiável, em vez de inferir estado:

  ```sql
  BEGIN;

  ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS is_active boolean;

  DO $backfill_gate$
  BEGIN
    IF EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE is_active IS NULL
    ) THEN
      RAISE EXCEPTION
        'Backfill de profiles.is_active requer mapeamento aprovado da fonte histórica de ativação';
    END IF;
  END;
  $backfill_gate$;

  ALTER TABLE public.profiles
    ALTER COLUMN is_active SET DEFAULT true;
  ALTER TABLE public.profiles
    ALTER COLUMN is_active SET NOT NULL;

  COMMIT;
  ```

  Antes de remover o gate, consultar metadados e identificar explicitamente a
  fonte histórica; escrever um `UPDATE ... WHERE is_active IS NULL` que preserve
  cada ativo/inativo conhecido e validar contagens por papel. Não usar
  `TeamMember.active` para administradores nem presumir que ausência de vínculo
  significa perfil ativo. Nenhuma linha de usuário foi consultada ou alterada.
- Plano obrigatório de reconciliação: (1) em ambiente autorizado e somente
  leitura, inventariar colunas/defaults/constraints e contar perfis por papel e
  estado; (2) cruzar `auth.users`, `profiles` e `TeamMember` por e-mail
  normalizado e `company_id`, reportando órfãos, duplicatas, conflitos e
  correspondências não unívocas, sem gravar; (3) submeter pares 1:1 explícitos
  para aprovação; (4) só após aprovação, aplicar backfill transacional para
  staff a partir de `TeamMember.active`, com condições de mesma empresa e
  pós-contagens; (5) obter decisão individual para perfis administrativos, pois
  não há fonte histórica de ativação comprovada; (6) então definir default e
  `NOT NULL`. Nunca inferir associação por nome ou ativação pela ausência de
  vínculo.
- Validação desta rodada: frontend 163/163 testes (39 arquivos); TypeScript e
  build passaram; Edge Functions 38/38; contrato SQL estático 8/8; build do
  backend passou; lint sem erros e com sete avisos React já existentes; `git
  diff --check` passou. O build frontend preserva o aviso do chunk de 867,39 kB.
  O teste frontend usou diretório de ambiente vazio e valores fictícios da
  configuração pública; nenhum `.env` foi lido.
- Primeira execução Vitest sem variáveis públicas falhou ao carregar duas
  suítes por configuração ausente; a repetição com placeholders públicos
  fictícios passou 163/163.
- Suíte integrada backend não executada: os cinco arquivos de teste chamam
  `prepararBanco()`, cujo helper importa `dotenv/config`, apaga/recria o schema
  de teste e executa `prisma migrate deploy`. Não foi possível executar essa
  suíte respeitando as restrições desta etapa. pgTAP também não foi executado.
- Naquela rodada não houve alteração de dependências, migrations, SQL remoto ou
  estado remoto; nenhuma função foi publicada e ainda não havia commit, push ou
  deploy. A proposta SQL acima permanece não executada.

## Execução local retomada — 2026-12-29

- Implementação local concluída para a auditoria de identidade, recuperação,
  convites e hierarquia. O favicon institucional e os testes de recuperação já
  existentes foram preservados; `invite-admin` exige Auth canônico e perfil
  ativo, e `invite-staff` deriva empresa/papel do perfil `company_admin` ativo.
  O frontend não oferece ao administrador de empresa um caminho para convidar
  `platform_admin` nem para escolher outro tenant.
- O Express legado protege `/setup-company`, `/impersonate` e
  `/company/admin/all` com identidade administrativa canônica; o helper usa o
  e-mail consultado do usuário autenticado no banco. Fixtures de teste criam
  empresas diretamente no banco local de teste, sem contornar a autorização
  exercitada pela API.
- A migration SQL e o schema bootstrap incluem a identidade Auth canônica,
  exigência positiva de `is_active`, bloqueio contra promoção não autorizada e
  ACL restritiva. Foram acrescentados contratos SQL estáticos e casos pgTAP
  para perfil canônico inativo, `platform_admin` não canônico e tentativa de
  alterar o papel de outro usuário. O teste pgTAP não foi executado: não houve
  aplicação de migration nem conexão autorizada ao Supabase.
- Testes executados: backend direcionado 38/38; backend completo 95/95;
  Edge Functions 38/38 na revisão final; contrato estático do schema 8/8. Frontend completo
  passou 153/153 quando executado com valores fictícios locais para
  `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`; a primeira tentativa sem
  configuração teve 144 testes aprovados e 2 suítes não carregaram. TypeScript
  `npx tsc -b --pretty false`, build frontend e build backend passaram. Lint
  frontend terminou sem erros, com 7 avisos React; build frontend mantém aviso
  de chunk acima de 500 kB.
- Nenhum teste de recuperação real com e-mail, Auth hospedado ou alteração da
  senha foi possível; depende de projeto Supabase e conta de teste autorizados.
  Não foi possível confirmar quantos perfis remotos têm `platform_admin` nem se
  o e-mail canônico está ativo; isso exige consulta autenticada ao Supabase.
  Template Auth/Resend, redirect allowlist, Vercel e funções remotas permanecem
  sem alteração.
- Registro histórico do checkout anterior: `git rev-parse --show-toplevel`
  retornou `/home/dilneysantos`, fora da raiz esperada. Em 2026-12-29 foi criado
  o checkout independente `gestorpro-github`; a raiz e o `origin` foram
  verificados nesse diretório. Naquele momento, as 64 alterações transferidas
  ainda estavam sem staging e sem commit. Nenhum push foi feito naquela etapa.

## Revisão final do checkout independente — 2026-12-29

- [x] Raiz Git confirmada em `gestorpro-github`, branch `main`, `origin`
  apontando para `https://github.com/DilnSant/gestorpro.git`; 64 arquivos
  transferidos revisados sem acesso aos diretórios preservados ou `.env`, mais
  duas correções locais (favicon institucional e configuração Vitest) durante
  esta revisão.
- [x] Favicon corrigido para um símbolo institucional Gestor Pro; o asset
  anterior era a marca da Vercel. Teste de conteúdo do favicon incluído.
- [x] Corrigida a identidade tipada na Edge Function `upload-file` e incluído
  teste de upload permitido para o administrador canônico ativo.
- [x] Configurado Vitest com `jsdom` e `tests/setup.ts`; a execução normal
  anterior falhava com `document is not defined` em 87 casos.
- [x] Frontend 153/153; Edge Functions 38/38; contrato SQL estático 8/8;
  TypeScript/build frontend e build backend passaram; lint sem erros, com 7
  avisos React; `git diff --check` passou.
- [ ] A suíte backend 95/95 não foi repetida porque o harness executa
  `prisma migrate deploy`, proibido nesta etapa. pgTAP exige aplicar migrations
  e também não foi executado. `npm audit` não foi consultado porque esta etapa
  proíbe operações remotas.
- [ ] Naquele fechamento, não foi possível confirmar estado Auth/RLS remoto, o cadastro real do
  SUPER_ADMIN, e-mail/Resend, redirects de recuperação ou a allowlist do
  Supabase sem acesso remoto autorizado. Nenhuma migration, publicação,
  alteração remota, commit ou push foi realizado naquela revisão.
- [ ] A migration de ciclo de vida adiciona `profiles.is_active NOT NULL
  DEFAULT true`. Antes de aplicá-la, confirmar se o schema remoto já tem um
  campo de ativação equivalente e se esse default não reativa contas antigas;
  não executar até validar o mapeamento/backfill de estado com os responsáveis.
- [x] A pendência histórica de mensagens fixas “Bruno Lava Car” foi atendida
  localmente em 2026-12-29 pelas telas de equipe, OS, orçamentos e financeiro.
  A identidade dinâmica está versionada no commit
  `1f2dc1a8df4ca7881dbb6bf0dd9c600349a815db`; os testes locais não representam
  validação funcional remota.

### Auditoria final de ciclo de vida e preparação seletiva — 2026-12-29

- [x] Raiz Git confirmada exatamente em `gestorpro-github`, `origin` confirmado
  como `https://github.com/DilnSant/gestorpro.git`, branch `main`; nenhum arquivo
  staged. Há 73 caminhos pendentes, cinco deles dependências/artefato excluídos.
- [x] Nas quatro telas solicitadas, a identidade visível deriva de
  `user.company.name`; `platform_admin` sem tenant vê GestorPro. Não há as
  grafias “Bruno Lava Car”/“Bruno Lavacar” nos quatro arquivos. WhatsApp de OS
  e orçamento usa a mesma identidade dinâmica.
- [ ] `20261224015448_admin_lifecycle_and_team_access.sql` segue bloqueada. A
  coluna `profiles.is_active` não aparece em migrations anteriores versionadas;
  o schema bootstrap não comprova o estado remoto. `ADD COLUMN IF NOT EXISTS
  ... NOT NULL DEFAULT true` pode atribuir `true` a perfis existentes se a
  coluna não existir, com risco de reativação quando a fonte anterior estiver
  em outro lugar. A migration não reconcilia `TeamMember.profile_id`; nenhum
  vínculo nem estado foi inventado.
- [x] O SQL fail-closed proposto não foi executado nem substitui a migration:
  adiciona a coluna nullable sem default se ausente, aborta ao encontrar NULL e
  só então define default para novos registros e `NOT NULL`. Preserva valores
  conhecidos, mas não faz backfill; com coluna ausente em tabela populada,
  abortará até existir mapeamento aprovado. Estado remoto desconhecido.
- [x] Testes repetidos: frontend 163/163 (39 arquivos), Edge Functions 38/38,
  contrato SQL estático 8/8, TypeScript, builds frontend/backend e lint (zero
  erros, sete avisos) passaram. `git diff --check` passou; build frontend avisa
  chunk de 867,39 kB. Backend integrado e pgTAP não rodaram pois exigem
  migrations/schema de teste.
- [x] A classificação seletiva daquela auditoria foi concluída depois: a entrega
  de identidade dinâmica foi isolada em 13 arquivos e commitada no SHA
  `1f2dc1a8df4ca7881dbb6bf0dd9c600349a815db`. Os demais caminhos, incluindo
  migrations e testes pgTAP bloqueados, e mudanças amplas de Auth/backend/Edge
  Functions/documentos históricos seguem fora desse commit.
- [x] Naquele fechamento não houve Git de escrita, SQL, migration, publicação,
  deploy ou alteração remota/de dependência. Nenhum `.env` foi aberto ou
  incluído.

### Correção de identidade do platform admin supervisionando tenant — 2026-12-29

- [x] Corrigido o caso em que as telas usavam sempre “GestorPro” para
  `platform_admin`, mesmo com `selectedCompanyId`. As quatro páginas agora
  consultam `getCompany` para o tenant já selecionado e exibem seu nome; sem
  tenant selecionado, mantêm a identidade institucional. A consulta passa pelo
  serviço existente, que valida perfil/escopo, sem alterar role, `company_id`,
  RLS ou autoridade.
- [x] Os testes cobrem cada tela com tenant selecionado, GestorPro sem seleção
  nas telas de equipe/financeiro, e troca de tenant (Horizonte → Atlântico) com
  chave de consulta separada e sem identidade antiga renderizada.
- [x] Identificada e corrigida uma lacuna nos documentos A4: cabeçalho, logo,
  contatos e rodapé não usam mais marca/contatos fixos; resolvem a empresa pelo
  tenant autenticado ou selecionado. Sem tenant, o documento usa GestorPro e
  não busca empresa. O cache compartilha `['company', companyId]` com o layout;
  escopo de dados, permissões e RLS não foram alterados.
- [x] Testes direcionados da finalização A4/tenant: 26/26 em quatro arquivos;
  suíte completa com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` públicos
  fictícios apenas no processo: 39 arquivos, 172/172 testes. TypeScript passou;
  lint passou sem erros, com 7 avisos React; build passou, com aviso de chunk
  acima de 500 kB.
- [x] Naquela consolidação, os nove caminhos previamente aprovados
  permaneceram staged; também foram staged `DocumentPrintA4.tsx`,
  `PrintHeaderA4.tsx`, `README.md` e `PENDENCIAS.md`. As alterações efetivas em
  `financial-identity.test.tsx` e `supabase-data-pages.test.tsx` foram incluídas
  nos mesmos caminhos já staged. Nenhum caminho independente foi incluído.
- [x] Naquele fechamento da revisão, `git diff --check` e
  `git diff --cached --check` passaram; ainda não havia commit, push, migration,
  SQL remoto, publicação de Edge Function, deploy ou mudança remota. O commit
  local posterior está registrado no estado atualizado acima.

### Isolamento do staging de identidade dinâmica — 2026-12-29

- [x] O índice foi separado por hunks em `TeamMembers.tsx`: ficaram staged
  somente a consulta/identidade da empresa; os hunks de convite, e-mail,
  vínculo de membro e edição de função permaneceram preservados e unstaged.
- [x] `team-member-access.test.tsx` contém no índice somente os casos de nome
  da empresa autenticada, GestorPro sem tenant e tenant supervisionado. Os dois
  testes de salvar membro e enviar convite continuam preservados no worktree,
  fora do staging.
- [x] A assinatura staged de `inviteStaff` continua com dois argumentos;
  `TeamMembers.tsx` staged não a chama com três. `team.ts` não foi incluído no
  staging. O TypeScript foi executado numa cópia temporária construída de HEAD
  mais o diff staged e passou (`npx tsc -b --pretty false`).
- [x] Na mesma cópia isolada, os quatro arquivos de teste direcionados passaram
  (4 arquivos, 24/24 testes), com valores públicos fictícios somente no
  processo. Não foi repetida a suíte completa, lint ou build; os resultados
  anteriores 26/26 e 172/172 pertencem ao worktree completo, não ao índice
  isolado.
- [x] Naquele snapshot havia 13 caminhos staged. Todas as alterações restantes,
  inclusive os hunks não relacionados de `TeamMembers.tsx`, os dois testes de
  convite e `frontend/src/lib/services/team.ts`, ficaram fora do staging e
  foram preservadas após o commit. `git diff --check` e
  `git diff --cached --check` passaram na conferência final daquela separação.
- [x] Naquele momento ainda não havia commit, push, reset, restore, checkout,
  rebase, migration, SQL remoto, publicação, deploy ou alteração remota. O
  commit local posterior está registrado no estado atualizado no início deste
  documento; push, deploy e alteração remota continuam não realizados.

### Auditoria dos deployments Vercel — 2026-12-26

- [x] Os cinco deployments analisados apontam para o SHA `e222a6627562ecea0e317ca887c0e39bb3a5a494`. Os redeploys `dpl_AM3v2ViRw4Ft6yq25kX43nkTpzHE` (produção, origem `dpl_uedSyRH41VvkZfxYvD7CVXMpQzYY`) e `dpl_Av2gcqR3BDPTdyMCWRa58kg9d2S7` (preview, origem `dpl_2ArZsNfZbBxEmfn1bNn1e9XqEc15`) não podem conter arquivos que ainda estão somente no worktree atual.
- [x] O domínio `gestorpro-dun.vercel.app` está associado ao deployment de produção atual `dpl_AM3v2ViRw4Ft6yq25kX43nkTpzHE`. A inspeção autenticada do HTML continua exibindo o título antigo `Bruno Lava Car — Estética Automotiva`.
- [x] Os bundles dos cinco deployments contêm as rotas antigas de recuperação, mas não contêm a classe visual branca/foco e a propagação de e-mail adicionadas no worktree atual; nenhum contém o `StartupErrorBoundary` atual.
- [x] `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` estão cadastradas na Vercel para Preview e Production. A configuração foi apenas auditada; não foi alterada nesta execução.
- [ ] Publicar a correção commitada em `1f2dc1a8df4ca7881dbb6bf0dd9c600349a815db`:
  após autorização de publicação, enviar para `origin/main` e confirmar um novo
  deployment Preview originado exatamente desse SHA, seguido do smoke test,
  antes de qualquer promoção para produção. Ainda não houve push ou deploy.

### Auditoria Vercel e identidade institucional — 2026-12-26

- [x] Confirmada a causa verificável da divergência visual: `gestorpro-green.vercel.app`
  responde HTTP 200, mas o HTML publicado ainda referencia o bundle anterior e
  exibe Bruno Lava Car na página pública; o deployment não contém as alterações
  locais atuais.
- [x] Build local atual concluído com TypeScript e Vite; o HTML gerado usa o
  título Gestor Pro e os testes de identidade/login passaram.
- [x] Telas públicas de recuperação e redefinição de senha passaram a usar a
  identidade institucional Gestor Pro; o dashboard usa o nome da empresa ativa,
  sem nome fixo de tenant.
- [x] Publicar o Preview corrigido em
  `https://gestorpro-6lociaa8w-dilneysantosdeveloper-9816s-projects.vercel.app`.
  O build remoto passou e o deployment ficou com status `Ready` no ambiente
  `Preview`, sem promover a produção.
- [x] Validar pelo bypass autenticado da CLI que `/`, `/login`, `/admin`,
  `/dashboard`, `/aceitar-convite`, `/recuperar-senha` e `/redefinir-senha`
  retornam HTTP 200 com o título institucional Gestor Pro.
- [ ] Repetir o smoke test funcional com sessões reais de `platform_admin`,
  Bruno Lava Car e uma segunda empresa. A proteção Vercel Authentication bloqueia
  acesso público anônimo ao Preview; a CLI criou um bypass de automação para a
  validação técnica, que deve ser revogado no painel/CLI quando o teste terminar.
- [ ] Repetir login real do `platform_admin`, administrador Bruno Lava Car e
  administrador de uma segunda empresa após a publicação; os testes locais e
  de Edge Functions passaram, mas não substituem uma sessão real em produção.

### Tela branca no Preview — investigação 2026-12-26

- [x] Comparado o deployment Preview com o código local: o deployment foi
  criado sem `gitSource` e o bundle não contém `VITE_SUPABASE_URL` nem
  `VITE_SUPABASE_ANON_KEY`; o deployment de produção antigo ainda contém a
  configuração embutida e serve o bundle anterior.
- [x] Reproduzida a falha sem `.env.local`: `resolveSupabaseConfig()` lançava
  durante o import de `App`, antes do React montar, deixando `#root` vazio.
- [x] Adicionado `StartupErrorBoundary` e carregamento assíncrono de `App` para
  substituir a tela branca por um diagnóstico visível e acionável.
- [x] Validação: `npm test` (36 arquivos, 146 testes), `npx tsc -b --pretty
  false`, `npm run build`, lint sem erros (avisos React já existentes), login
  local renderizado e build sem `.env.local` exibindo o fallback de configuração.
- [ ] Cadastrar `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nos ambientes
  Preview e Production da Vercel e publicar um novo Preview; essa configuração
  externa não foi alterada por esta execução.

### Recuperação de senha — correção local 2026-12-26

- [x] Links `Esqueci minha senha` e `Voltar para entrar` usam texto branco,
  sublinhado identificável, hover e foco visível em fundo escuro.
- [x] `RequestPasswordReset` mantém `window.location.origin` e a rota
  `/redefinir-senha` como `redirectTo`, sem localhost fixo em produção.
- [x] `ResetPassword` exige callback com `code`, `token_hash` ou `access_token`,
  valida a sessão retornada pelo Supabase, bloqueia rota sem callback e remove
  query/hash da URL sem registrar tokens.
- [x] Após atualizar a senha, o e-mail da sessão recuperada é levado ao login;
  senha fraca, confirmação divergente, erro do Auth e link expirado continuam
  tratados em português.
- [x] Criados `supabase/templates/recovery.html` e o bloco
  `auth.email.template.recovery` em `supabase/config.jsonc`, com assunto pt-BR,
  identidade Gestor Pro e `{{ .ConfirmationURL }}`.
- [x] Testes direcionados: 11/11; suíte frontend: 37 arquivos, 149 testes;
  TypeScript e build de produção passaram; lint passou com avisos React já
  existentes.
- [ ] Cadastrar as variáveis públicas no Preview/Production da Vercel.
- [ ] Copiar o assunto e HTML de `recovery.html` em Supabase Dashboard →
  Authentication → Email Templates → Reset Password, confirmar a allowlist da
  URL `https://gestorpro-green.vercel.app/redefinir-senha` e executar um teste
  real de recebimento, aceite, troca e novo login. Nenhuma alteração hospedada
  foi feita nesta execução.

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

- Auditoria de senha PostgreSQL do Supabase (2026-12-24): a busca local
  encontrou `DATABASE_URL` e `DIRECT_URL` somente em `backend/.env`; ambas são
  conexões diretas na porta 5432 e apontam para um projeto Supabase diferente
  daquele configurado no frontend. Nenhuma string PostgreSQL por pooler foi
  encontrada. `frontend/.env.local` contém somente URL da API e chave pública;
  o endpoint Auth desse projeto respondeu HTTP 200, o que não autentica uma
  conexão PostgreSQL. A nova senha não foi injetada no ambiente desta execução,
  então as URLs locais não foram regravadas nem testadas com autenticação para
  evitar aplicar a credencial do projeto errado. O backend Express é legado e
  sua URL de destino precisa ser confirmada antes de atualizar essas duas
  entradas. O painel da Vercel não está conectado a esta sessão; a configuração
  pública do frontend não usa senha PostgreSQL. No Supabase hospedado, o painel
  mostra quatro Edge Functions e nenhum segredo customizado; o segredo padrão
  `SUPABASE_DB_URL` é gerenciado pelo Supabase e atualiza após reset da senha.
  O painel de migrations mostra as duas migrations anteriormente aplicadas; a
  migration local `20261224015448_admin_lifecycle_and_team_access.sql` segue
  pendente. Nenhuma migration ou function foi executada/publicada nesta
  auditoria.

- Revalidação final da administração e identidade multiempresa (2026-12-23):
  após as alterações locais, a suíte frontend completa passou com 34 arquivos e
  141 testes; `npx tsc -b --pretty false` e `npm run build` passaram. Os testes
  de Edge Functions passaram com 25 casos. `npm run lint` terminou sem erros e
  reportou cinco avisos React já existentes; o build mantém o aviso do bundle
  JavaScript acima de 500 kB. `git diff --check` passou. A branch `main` está
  alinhada com `origin/main` (zero commits à frente); as alterações permanecem
  no workspace e não foram commitadas nem publicadas. Nenhuma alteração remota
  de Supabase foi executada nesta validação.

- Administração e identidade multiempresa (2026-12-23): a migration local
  `20261224015448_admin_lifecycle_and_team_access.sql` adiciona estado confiável
  `profiles.is_active`, e-mail opcional/vínculo de Auth em `TeamMember` e chave
  estrangeira composta que impede ligar o membro a um usuário de outra empresa.
  Helpers de autorização do banco deixam de resolver papel/empresa de perfis
  inativos, mesmo com JWT ainda válido. O console permite convidar
  `company_admin`, editar nome/empresa e ativar/desativar sem permitir escolher
  papel; só `platform_admin` validado no servidor executa essas ações. Convites
  de staff pelo formulário de responsável criam/vinculam o perfil apenas quando
  acesso é solicitado; vínculo duplicado é rejeitado. O formulário de equipe
  aceita cargos personalizados e o administrador da plataforma só convida staff
  para a empresa selecionada e validada no servidor. Login público usa a marca
  GestorPro e o console da plataforma usa o mesmo símbolo. Ainda não aplicado
  nem publicado no Supabase hospedado.
  Desativar um responsável vinculado também bloqueia o papel staff/tenant; apagar
  seu registro desativa o perfil vinculado. Validação local: frontend 34
  arquivos/141 testes; Edge Functions 25 testes; pgTAP 6 arquivos/72 testes;
  TypeScript e build passaram. Lint passou com cinco
  avisos React já registrados. Não houve envio real de e-mail. Reenvio de convite
  vencido e revogação efetiva do token seguem pendentes: desativar o perfil
  bloqueia o app, mas o token pendente do Supabase Auth pode continuar válido até
  expirar. Não houve convite real nem login de usuário convidado nesta rodada.
  Financeiro e fechamento mensal são telas/relatórios calculados dos dados
  operacionais, sem tabelas financeiras próprias para CRUD separado.
  Segurança operacional: a execução acidental do runner legado do backend
  imprimiu a URL configurada com credencial e falhou na conexão antes de acessar
  o banco. Rotacione a senha do banco e atualize o segredo no ambiente do backend;
  nenhuma operação de schema foi concluída por esse runner.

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

- Revisão Gestor Pro (2026-12-24): bloqueado acesso empresarial sem `company_id`
  válido; `platform_admin` continua sem tenant. Upload de logo agora restringe
  PNG/JPEG/WEBP, confere magic bytes, MIME, extensão e tamanho real até 10 MiB,
  mantendo caminhos isolados por empresa. O cadastro de empresa ganhou
  pré-visualização e upload de logo, persistindo somente `logo_storage_key`;
  substituição remove a logo antiga apenas após a atualização bem-sucedida.
  `invite-admin` e `invite-staff` consultam a empresa no servidor e enviam
  `company_name`, `company_logo_storage_key` e URL assinada temporária como
  metadata do Supabase Auth. O template local usa esses dados e
  `{{ .ConfirmationURL }}`. Testes focados de frontend, handlers e build
  passaram; a suíte completa do Vitest ficou pendente por travamento de workers.
  Não foram aplicados migrations, publicados Edge Functions, alteradas
  credenciais/ambiente, feitos deploys, commits ou pushes. O template hospedado
  no Dashboard Supabase ainda precisa ser conferido manualmente.
