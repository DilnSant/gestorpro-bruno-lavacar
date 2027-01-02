# Arquitetura do GestorPro — o que está no ar

Atualizado em 2027-01-02, a partir de conferência no GitHub, na Vercel e em
execução local de build/testes. Este documento existe para encerrar a confusão
entre as duas arquiteturas presentes no repositório.

## Produção hoje

- **Frontend** React + TypeScript + Vite, publicado na Vercel a partir da pasta
  `frontend/` (vale o `frontend/vercel.json`: install e build do frontend,
  saída `dist/`).
- **Supabase** como backend real: Auth, PostgreSQL com RLS, Edge Functions
  (`invite-admin`, `invite-staff`, `platform-directory`, `upload-file`) e
  Storage. O frontend fala direto com o Supabase; não chama `/api`.
- **Domínio de produção:** `gestorpro-dun.vercel.app`.
  A URL `gestorpro-green.vercel.app`, citada em relatórios antigos, serve um
  bundle diferente e **não** é domínio deste projeto. Não usar como referência.
- Variáveis do frontend na Vercel: `VITE_SUPABASE_URL` e
  `VITE_SUPABASE_ANON_KEY` em Preview e Production. Preview usa o mesmo
  Supabase de produção: cuidado ao testar escrita em preview.

## Backend Express/Prisma — mantido, mas fora do ar

`backend/`, `api/index.ts` e o `vercel.json` da raiz descrevem uma API
Express + Prisma que **não está publicada**: em produção, `/api/*` devolve a
página do app. Por decisão do Dilney em 2027-01-02, esse código fica no
repositório por enquanto. Enquanto estiver fora do ar:

- não tratar `backend/` como fonte de verdade de regras de negócio;
- as variáveis `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET` e `CORS_ORIGINS`
  na Vercel são desse backend e hoje não têm uso em produção;
- se um dia a API voltar, ela tem autenticação própria (JWT) e acesso direto
  ao banco: isso é decisão de segurança, não detalhe de deploy.

## Histórico que explica a confusão

O projeto da Vercel já publicou a partir de outro repositório
(`gestorpro-bruno-lavacar`) antes de apontar para `DilnSant/gestorpro`.
Rollback para deployment antigo pode voltar para código de outro repositório.

## Verificações locais

- Frontend: `cd frontend && npm ci --workspaces=false && npm test && npm run lint && npm run build`.
  Os testes usam variáveis fictícias do Supabase definidas no
  `vitest.config.mts`; nenhum teste deve falar com produção.
- CI: `.github/workflows/frontend.yml` roda lint, testes e build a cada push
  na `main` e em pull requests.
- Testes de backend/SQL exigem PostgreSQL descartável
  (`TEST_DATABASE_URL`/`TEST_DIRECT_URL`) e não rodam no CI do frontend.
