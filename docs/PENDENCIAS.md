# Checklist de migração e deploy

Atualizado em: 2026-12-10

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

Consulte [BACKLOG.md](../BACKLOG.md) para justificativas e o estado histórico dos
itens. A migração atual não deve apagar nem reatribuir dados históricos sem plano
e backup verificado.

## Configuração e validação externa

- [ ] Confirmar no Supabase de staging o bootstrap/schema atualizado e executar
  `supabase test db`/pgTAP; Docker local não foi autorizado. PGlite é evidência
  funcional local, não substitui o ambiente Supabase.
- [ ] Executar `deno test supabase/functions/upload-file/` com Deno instalado; os testes equivalentes do handler passaram com Node nativo.
- [ ] Provisionar Auth users e `public.profiles` por procedimento administrativo
  seguro, sem senhas fixas no repositório.
- [ ] Configurar e testar Edge Function secrets no Supabase; nunca expor
  `service_role` no frontend.
- [ ] Executar o dry-run do [runbook de provisionamento](./runbooks/supabase-provisioning-and-migration.md) contra cópia sanitizada, revisar a integridade e validar a aplicação dos perfis; o script não importa as tabelas de negócio.
- [ ] Confirmar `VITE_SUPABASE_URL` e chave pública nas configurações de Preview
  e Production da Vercel (valores não são registrados neste documento).
- [ ] Validar Root Directory `frontend`, build/output `dist` e fallback SPA na
  Vercel Preview.
- [ ] Executar matriz de acesso multi-tenant e por papel, incluindo Storage,
  antes do corte.
- [ ] Definir backup, transferência/checksum dos uploads, rollback seguro e
  janela de desligamento do Express antes de produção.

## Última execução registrada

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
