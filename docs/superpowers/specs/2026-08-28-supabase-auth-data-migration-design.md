# Migração do GestorPro para Supabase — especificação

## Objetivo e critérios de sucesso

Preparar o GestorPro para ser publicado com `frontend/` como raiz na Vercel,
usando Supabase Auth, PostgreSQL e Storage sem depender do Express em produção.
Preservar a identidade Bruno Lava Car — Estética Automotiva e os fluxos existentes
do produto, com autorização por tenant aplicada no banco.

A migração estará apta para corte quando:

- login, restauração de sessão e logout funcionarem com Supabase Auth;
- a oficina Bruno Lava Car estiver isolada dos demais tenants;
- usuários de equipe só criarem OS e consultarem as próprias OS, sem acessar
  ordens alheias, telas administrativas ou relatórios;
- o administrador da plataforma mantiver os recursos administrativos atuais,
  incluindo seleção/impersonação de empresas, sem transformar isso em privilégio
  para administradores de oficina;
- operações com invariantes de negócio forem atômicas e validadas no banco;
- arquivos não forem públicos por padrão e forem servidos por URLs assinadas;
- TypeScript, lint, testes e build do frontend passarem antes de retirar o
  Express do caminho de produção.

## Situação atual

O frontend usa `frontend/src/lib/api.ts` como cliente HTTP, guarda JWT próprio do
Express e chama rotas de autenticação, CRUD, relatórios, upload e arquivos. O
estado de sessão e os papéis são geridos por `frontend/src/context/CompanyContext.tsx`.
O backend implementa essas operações com Express e Prisma; o schema atual usa
PostgreSQL e contém `User`, `Company`, `Client`, `Vehicle`, `ServiceOrder`,
`Quote`, itens relacionais, `Note`, `TeamMember`, `CatalogItem` e `Upload`.

O modelo atual de usuário tem papéis `admin`, `owner` e `funcionario`, mas não
registra autoria da OS. Os arquivos são guardados no banco pelo backend. As regras
atuais de negócio, especialmente a conversão de orçamento em OS, numeração,
recálculo de valores e isolamento, são referência funcional a preservar.

## Arquitetura proposta

O React/Vite falará diretamente com Supabase usando a chave pública
(`anon`/publishable). Supabase Auth será a identidade; políticas RLS serão a
fronteira de autorização para tabelas e Storage. O `company_id` será obtido do
perfil protegido e validado no banco, nunca de entrada controlada
pelo navegador. Toda tabela de negócio continuará vinculada a `company_id`.

Uma tabela `profiles`, com `id = auth.uid()`, será a fonte confiável do papel e do
vínculo de empresa, administrados por migração ou operação privilegiada,
independentes de `user_metadata` editável pelo usuário. Cada perfil terá no
máximo uma empresa: `platform_admin` não terá empresa e `company_admin`/`staff`
terão o `company_id` da oficina:

- `platform_admin`: administrador da plataforma, sem empresa própria; mantém o
  acesso administrativo global e a seleção/impersonação já existente;
- `company_admin`: administrador da Bruno Lava Car, restrito ao `company_id`
  dessa oficina;
- `staff`: usuário de equipe associado à mesma empresa, com autorização
  operacional limitada.

Não haverá cadastro público nem papel definido no cliente. As contas iniciais
serão provisionadas no Supabase Auth por processo administrativo seguro. O
administrador da plataforma será atribuído por operação confiável que valide a
identidade autenticada; a aplicação não permitirá que uma conta atribua a si
mesma esse papel. Senhas serão definidas fora do repositório, e credenciais
iniciais deverão ser trocadas. A criação futura de usuários da equipe usará uma
Edge Function autenticada e autorizada, com `service_role` apenas no ambiente
server-side. Essa chave nunca será incluída no frontend.

O contexto React será adaptado para observar a sessão do Supabase Auth, carregar
o perfil confiável e derivar as rotas permitidas do papel. Não haverá JWT próprio
do Express nem manipulação manual de tokens; persistência e renovação da sessão
ficarão sob responsabilidade do SDK oficial do Supabase. Também não haverá
impersonação simulada apenas por estado local.
Operações privilegiadas de plataforma terão autorização no banco/servidor além
da proteção visual das rotas.

## Autorização e dados

Políticas RLS explícitas serão aplicadas a todas as tabelas de negócio, inclusive
itens e relações subordinadas. A resolução do tenant usará o perfil associado ao
usuário autenticado. Ausência de perfil ou empresa deverá negar acesso, nunca
remover o filtro. Nenhuma política confiará em `company_id`, papel ou autoria
recebidos em corpo, query, header ou metadata editável.

| Capacidade | `platform_admin` | `company_admin` | `staff` |
|---|---|---|---|
| Administração de empresas | Global, conforme o painel atual | Apenas a própria empresa | Nenhuma |
| Clientes, veículos e catálogo | Global para suporte | Leitura e escrita na própria empresa | Leitura apenas na própria empresa |
| Ordens de serviço | Global para suporte | Leitura e escrita na própria empresa | Criar e ler apenas as próprias OS |
| Orçamentos, notas, equipe, relatórios e financeiro | Global para suporte | Conforme operações existentes na própria empresa | Sem acesso |
| Storage | Acesso administrativo controlado | Acesso à própria empresa | Apenas operações necessárias às próprias OS, se anexos forem habilitados |

O criador da OS será registrado em `created_by_id` como `auth.uid()` e não poderá
ser alterado pelo cliente. Uma migração/backfill definirá tratamento explícito
para ordens históricas sem autoria; elas não serão atribuídas arbitrariamente a
um usuário de equipe. A política permitirá ao `staff` ler somente OS cujo criador
seja ele, e itens/relacionamentos só serão acessíveis quando a OS pai passar pela
mesma autorização. Acesso a dados auxiliares (cliente, veículo e catálogo) será
limitado à própria empresa.

Administradores de oficina ficam restritos ao tenant associado no perfil. O
administrador da plataforma poderá atuar entre empresas por políticas específicas
e auditáveis; a seleção de uma empresa na interface não altera a identidade nem
concede privilégios a outros papéis.

## Operações de negócio

Leituras e CRUDs compatíveis poderão usar consultas Supabase tipadas diretamente,
sempre sob RLS. Cálculos ou transições com invariantes não serão implementados
como sequência de writes confiada à UI:

- criação de OS: validar tenant, cliente/veículo, autoria, itens e valores; gerar
  número por empresa e persistir a ordem e itens numa única transação;
- edição/atualização de status: validar papel, empresa, estado atual e transição
  permitida;
- conversão de orçamento: operação atômica e irreversível, impedindo conversão
  duplicada e bloqueando edição/exclusão após conversão;
- totais: recalcular no banco a partir dos itens e armazenar dinheiro em inteiros
  de centavos (`*_cents`), sem aceitar total calculado pelo navegador como fonte
  de verdade.

Essas operações serão implementadas como funções PostgreSQL/RPC ou Edge
Functions conforme a necessidade de segredo/integração externa. Cada entrada
validará `auth.uid()`, papel e tenant; funções com privilégios elevados terão
`search_path` fixo, privilégio mínimo e autorização explícita. Alterações
concorrentes de numeração/conversão deverão ser protegidas por constraints e
transação.

## Storage e privacidade

Uploads migrarão para bucket privado do Supabase Storage. O caminho incluirá
empresa e recurso de forma não confiável por si só; políticas validarão o perfil
e o registro pai. Leitura será feita por URLs assinadas de curta duração. O banco
armazenará chaves estáveis, não URLs assinadas. Tipos e tamanho serão validados;
arquivos nunca serão públicos por padrão.

Anexos legados serão copiados e verificados antes de remover a cópia anterior.
Logs não incluirão senhas, tokens, CPF/CNPJ, telefone, endereço ou conteúdo de
anexos.

## Frontend, identidade e Vercel

`frontend/src/lib/api.ts` será substituído por cliente Supabase e módulos de
acesso por domínio. As telas existentes serão migradas sem alterar a identidade
visual Bruno Lava Car, URLs de navegação ou comportamento funcional fora das
restrições de acesso aprovadas. A migração será incremental por grupos de telas,
mas sem manter duas fontes de autorização em produção.

Configuração de produção e Preview:

- `VITE_SUPABASE_URL`: URL pública do projeto Supabase;
- `VITE_SUPABASE_ANON_KEY` ou chave publishable equivalente: chave pública do
  cliente, protegida por RLS.

Não haverá `VITE_SERVICE_ROLE_KEY`, segredo JWT próprio, credencial de banco ou
segredo server-side no bundle. Segredos de Edge Functions serão configurados no
Supabase. A Vercel usará `frontend/` como Root Directory, instalará e construirá
o workspace frontend e publicará `dist`, mantendo o fallback SPA. A aplicação
estática não deverá encaminhar `/api` ao Express.

## Migração de dados e corte

1. Inventariar schema e dados existentes no PostgreSQL, arquivos, contas e
   relações; criar backup verificável antes de qualquer migração.
2. Aplicar migrations aditivas para perfil, autoria e constraints,
   além de RLS e funções. Não apagar nem recriar dados existentes.
3. Criar e validar contas Supabase Auth; associar os perfis às identidades
   verificadas. Tratar hashes Argon2 existentes como não portáveis sem teste
   explícito; não presumir equivalência com Supabase Auth.
4. Migrar os arquivos e conferir contagem/checksum e acesso com URLs assinadas.
5. Migrar frontend e validar com usuários de teste de cada papel e mais de uma
   empresa, sem desativar ainda o caminho de rollback.
6. Publicar Preview; executar a matriz de autorização, regressão funcional e
   build. Resolver qualquer acesso indevido ou falha antes do corte.
7. Fazer o corte para o frontend Supabase, monitorar erros e manter o Express
   disponível apenas durante a janela operacional de rollback acordada.

Rollback não pode reabrir acesso cross-tenant. Antes do corte, definir como
desabilitar usuários `staff` no caminho Express legado, que não possui exatamente
as novas restrições por autoria. Se a segurança do rollback não puder ser
garantida, rollback significa suspender o acesso afetado e restaurar a versão
anterior somente após neutralizar essa diferença de autorização.

## Testes e critérios de aceite

- TypeScript, lint, testes frontend e build Vite passam.
- Testes de RLS cobrem usuário anônimo, `company_admin`, duas contas `staff` e
  `platform_admin`; cobrem leitura e escrita nas tabelas raiz e subordinadas.
- Testes negativos tentam forjar `company_id`, papel e `created_by_id`, acessar
  OS de outro usuário, atravessar tenant, editar OS convertida e obter objeto
  privado de Storage sem permissão.
- Testes transacionais cobrem numeração concorrente, totais, criação de itens,
  transições de status e conversão duplicada/concorrente de orçamento.
- Testes de jornada cobrem login, restauração de sessão, logout, criação de OS
  pela equipe, consulta somente às próprias OS e telas administrativas.
- Testes de migração comparam contagem e integridade referencial dos dados e
  verificam acesso aos arquivos migrados.
- Vercel Preview produz `dist`, carrega a SPA e completa as operações sem
  chamadas ao Express.

## Fora de escopo e decisões

- Não reescrever regras de negócio sem relação com a migração.
- Não habilitar cadastro público.
- Não expor credenciais privilegiadas no navegador.
- Não remover dados históricos ou desligar o Express antes de backup, validação
  e corte aprovado.
- A criação administrativa de usuários, recuperação de senha e configuração de
  e-mail deverão usar os fluxos oficiais do Supabase Auth; não reutilizar senhas
  embutidas ou confiar em hashes sem validação.

## Riscos a resolver durante o plano

- RLS precisa cobrir cada tabela e cada caminho indireto de leitura/escrita,
  inclusive Storage e relações de itens.
- Dados legados de OS não têm autoria; a política de backfill deve preservar
  visibilidade dos administradores sem conceder ordens históricas a `staff`.
- O schema atual tem usuário único por e-mail e empresa singular. A migração não
  introduzirá vínculos múltiplos de empresa por usuário sem decisão de produto.
- A restauração de senha e entrega de e-mail dependem de configuração Supabase
  ainda não representada no repositório.
- A compatibilidade do Express legado com novos perfis e o plano de rollback
  devem ser demonstrados antes do corte.
