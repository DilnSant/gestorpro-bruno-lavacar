# Deploy Vercel — Bruno Lava Car

O deploy planejado publica somente `frontend/` como SPA estática. O navegador
acessa Supabase Auth, PostgreSQL protegido por RLS e Storage privado; não há
servidor Express nem rota `/api` nesse deploy. O backend legado permanece no
repositório até a migração de dados e a janela de rollback serem aprovadas.

## 1. Configurar o projeto Vercel

1. Importe `DilnSant/gestorpro-bruno-lavacar` em
   <https://vercel.com/new>.
2. Em **Project Settings → Build and Deployment**, defina **Root Directory**
   como `frontend/`. Não use a raiz do monorepo: ela ainda contém a configuração
   Vercel legada do Express.
3. Use o preset Vite. A configuração versionada em `frontend/vercel.json` define:
   - Install Command: `npm run vercel-install`
   - Build Command: `npm run vercel-build` (executa `npm run build`, TypeScript
     e Vite)
   - Output Directory: `dist`
   - fallback das rotas da SPA para `index.html`
4. Não configure funções, rewrites ou variáveis de banco para o Express. Se o
   deploy disser que falta `vercel-install`, confirme primeiro que Root Directory
   está em `frontend/`; o script existe em `frontend/package.json`.

## 2. Variáveis do frontend

Configure estes nomes em **Settings → Environment Variables** para Preview e
Production (e Development se usar `vercel dev`):

| Variável | Valor |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto Supabase correspondente ao ambiente |
| `VITE_SUPABASE_ANON_KEY` | Chave pública `anon` do mesmo projeto |

O cliente valida ambas durante a compilação. Preview deve apontar para um projeto
Supabase de staging com dados e contas de teste; Production aponta para o projeto
de produção. Se só houver um projeto, não use dados reais para smoke tests ou
operações de migração. Depois de alterar variáveis, gere um novo deployment.

`frontend/.env.example` contém apenas os nomes. Não versione `.env.local` nem
adicione `VITE_API_URL`, `DATABASE_URL`, senha de banco, JWT próprio, `service_role`
ou chave Supabase secreta ao frontend. Qualquer variável `VITE_*` é incorporada
ao código entregue ao navegador; a chave pública só é segura com RLS correto.

## 3. Configuração Supabase necessária

Faça as alterações no projeto Supabase do ambiente correspondente, não no bundle
Vite:

1. **Database:** aplique o bootstrap
   [`supabase/schema_bruno_lavacar.sql`](./supabase/schema_bruno_lavacar.sql)
   somente em um projeto vazio. O arquivo não é uma migration incremental para
   um banco com dados existentes. Para atualização, use migration revisada e
   backup restaurável conforme o
   [runbook](./docs/runbooks/supabase-provisioning-and-migration.md).
2. **Auth → URL Configuration:** em produção, o Site URL é
   `https://gestorpro-green.vercel.app`. Para o fluxo de convite, permita apenas
   `https://gestorpro-green.vercel.app/aceitar-convite`,
   `http://localhost:5173/aceitar-convite` e
   `http://127.0.0.1:5173/aceitar-convite`. Esses três destinos já foram
   cadastrados no projeto de produção. Não use wildcard amplo nem inclua URLs de
   Preview sem necessidade explícita.
3. **Auth → Providers → Email:** mantenha cadastro público desabilitado. Contas
   devem ser provisionadas por convite administrativo e associadas a um perfil
   verificado; não use senhas fixas compartilhadas. A aplicação ainda não oferece
   fluxo de recuperação de senha — essa pendência precisa ser resolvida antes de
   depender desse fluxo em produção.
4. **Edge Functions:** publique `upload-file` e `invite-staff` antes de habilitar
   os fluxos correspondentes. O runtime deve ter `SUPABASE_URL`,
   `SUPABASE_ANON_KEY` e `SUPABASE_SECRET_KEYS` configurados conforme o código
   das funções. `SUPABASE_SECRET_KEYS` contém a chave secreta no campo `default`;
   configure-a somente como segredo server-side das Edge Functions, nunca na
   Vercel ou no frontend. Se o navegador mostrar `Failed to send a request to
   the Edge Function`, confira **Network → OPTIONS** para
   `/functions/v1/upload-file` ou `/functions/v1/invite-staff`: uma resposta
   `404` com `NOT_FOUND` indica que a função não está publicada no projeto
   apontado pelo frontend ou que a URL pública aponta para outro projeto.
   Depois de publicar, o preflight deve aceitar `POST` e `OPTIONS` e a chamada
   seguinte deve chegar ao handler; confira também o log da função.
   O convite usa o `Origin` do app para escolher um callback validado e chama
   Auth com `redirectTo` explícito. O callback é `/aceitar-convite`.
5. **Auth → Emails → Invite user:** a página de templates só permite substituir
   o `ConfirmationURL` padrão por `TokenHash` quando o projeto tem SMTP próprio
   configurado (ou o plano permite edição com o serviço de e-mail Supabase).
   O template versionado em
   [`supabase/templates/invite.html`](./supabase/templates/invite.html) deve ser
   aplicado ao template **Invite user**. O link precisa manter o formato
   `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=invite`; a tela só
   valida o token depois que a pessoa clica em **Aceitar convite**, evitando que
   scanners de e-mail consumam o link. O projeto atual não tem SMTP próprio e o
   painel Free bloqueia a edição do template; não configurei um upgrade pago nem
   usei credenciais não fornecidas. Até o template ser aplicado, não considere
   o fluxo de convite por e-mail validado contra scanners.
6. **Storage:** confirme que o bucket `bruno-private` existe como privado e que
   as políticas de `storage.objects` isolam empresa e recurso. A aplicação grava
   caminhos estáveis e gera URLs assinadas temporárias; não torne o bucket público.

Consulte a documentação oficial de [redirect URLs do Supabase](https://supabase.com/docs/guides/auth/redirect-urls)
e de [controle de acesso do Storage](https://supabase.com/docs/guides/storage/security/access-control)
para conferir a configuração atual do painel.

## 4. Verificação de Preview antes da produção

Use contas de teste provisionadas em staging, uma empresa de teste e, quando
possível, dois tenants:

1. Abra as rotas da SPA diretamente e atualize a página; devem carregar sem 404.
2. Entre com Supabase Auth e confirme o carregamento de `profiles` e da empresa.
3. Verifique a leitura de clientes e veículos no tenant autorizado.
4. Como `staff`, crie e leia apenas uma OS própria; confirme que OS alheias,
   equipe, orçamentos, notas e telas administrativas não ficam acessíveis.
5. Como `company_admin`, crie um orçamento, aprove-o e converta-o em OS; confira
   numeração, totais em centavos e vínculo recíproco.
6. Envie/abra um arquivo de teste no Storage privado. Confirme que uma sessão
   não autorizada não consegue ler o objeto e que as URLs assinadas expiram.
7. Confira o console e a aba Network do navegador: nenhuma requisição deve ir a
   `/api`, `localhost:3000` ou ao Express. A regressão local é
   `frontend/tests/no-express-api.test.ts`.
8. Com um convite novo e SMTP/template configurados, confirme que abrir a
   mensagem leva a `/aceitar-convite`, que o simples carregamento não verifica o
   token, e que a senha inicial só é salva após a ação explícita do convidado.

Não faça cutover sem backup com restauração testada, contagens/checksums
reconciliados, pgTAP e matriz de autorização validados em staging. O script atual
de Task 9 prepara perfis e audita integridade, mas não importa tabelas de negócio;
consulte o runbook antes de qualquer migração real.

## 5. Monitoramento e rollback

Após publicar, acompanhe os logs do deployment Vercel e os logs de Auth, Data API,
Edge Functions e Storage no Supabase. Investigue falhas de login/perfil, erros
RLS, uploads e respostas 4xx/5xx; não registre senhas, tokens ou dados pessoais.

O rollback do frontend é a restauração do deployment Vercel previamente validado.
Não redirecione esse frontend para o Express como fallback automático. Antes de
reabrir qualquer versão legada, bloqueie o acesso de `staff` no Express ou
suspenda os acessos afetados: o backend antigo não aplica a mesma restrição de
autoria das OS. A janela, o responsável e os critérios de rollback precisam ser
aprovados antes do corte.

## Estado desta preparação

O cliente frontend foi desacoplado de `/api` e o build local produz `dist`.
O smoke test de Preview, a aplicação do schema/importação em staging, a matriz
externa de autorização e o cutover ainda dependem de configuração e validação
nos painéis Vercel/Supabase.
