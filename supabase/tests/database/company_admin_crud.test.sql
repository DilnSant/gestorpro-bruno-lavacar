BEGIN;

SELECT plan(18);

INSERT INTO public."Company" (id, name)
VALUES ('crud-company-a', 'CRUD Empresa A'), ('crud-company-b', 'CRUD Empresa B');
INSERT INTO auth.users (id, email)
VALUES ('56565656-5656-4656-8656-565656565656', 'crud-admin@example.test');
INSERT INTO public.profiles (id, display_name, role, company_id)
VALUES ('56565656-5656-4656-8656-565656565656', 'CRUD Admin', 'company_admin', 'crud-company-a');
INSERT INTO public."Client" (id, company_id, name)
VALUES ('crud-client-a', 'crud-company-a', 'Cliente A'), ('crud-client-b', 'crud-company-b', 'Cliente B');
INSERT INTO public."Vehicle" (id, company_id, client_id, plate, model)
VALUES ('crud-vehicle-a', 'crud-company-a', 'crud-client-a', 'CRD1234', 'Modelo A');
INSERT INTO public."CatalogItem" (id, company_id, name, type, unit_price_cents)
VALUES ('crud-catalog-a', 'crud-company-a', 'Serviço A', 'servico', 1200);
INSERT INTO public."TeamMember" (id, company_id, name, role)
VALUES ('crud-member-a', 'crud-company-a', 'Equipe A', 'Lavador');
INSERT INTO public."Note" (id, company_id, title, type)
VALUES ('crud-note-a', 'crud-company-a', 'Nota A', 'general');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '56565656-5656-4656-8656-565656565656', true);

SELECT is((SELECT count(*)::integer FROM public."Client"), 1, 'company admin reads only same-tenant clients');
SELECT lives_ok($$INSERT INTO public."Client" (company_id, name) VALUES ('crud-company-a', 'Cliente criado')$$, 'company admin creates client in own tenant');
SELECT lives_ok($$SELECT public.create_service_order(NULL, '{"client_id":"crud-client-a","vehicle_id":"crud-vehicle-a","items":[{"type":"service","description":"Lavagem","quantity":1,"unit_price_cents":1000}]}')$$, 'company admin creates an order through the transactional RPC');
SELECT lives_ok($$SELECT public.update_service_order((SELECT id FROM public."ServiceOrder" WHERE company_id = 'crud-company-a' LIMIT 1), '{"client_id":"crud-client-a","vehicle_id":"crud-vehicle-a","items":[{"type":"service","description":"Polimento","quantity":1,"unit_price_cents":1800}]}')$$, 'company admin updates own order through the transactional RPC');
SELECT lives_ok($$SELECT public.delete_service_order((SELECT id FROM public."ServiceOrder" WHERE company_id = 'crud-company-a' LIMIT 1))$$, 'company admin deletes own non-converted order through the transactional RPC');
SELECT lives_ok($$SELECT public.create_quote(NULL, '{"client_id":"crud-client-a","vehicle_id":"crud-vehicle-a","items":[{"type":"service","description":"Lavagem","quantity":1,"unit_price_cents":1000}]}')$$, 'company admin creates an estimate through the quote RPC');
SELECT lives_ok($$SELECT public.update_quote((SELECT id FROM public."Quote" WHERE company_id = 'crud-company-a' LIMIT 1), '{"client_id":"crud-client-a","vehicle_id":"crud-vehicle-a","items":[{"type":"service","description":"Polimento","quantity":1,"unit_price_cents":1800}]}')$$, 'company admin updates own estimate through the quote RPC');
SELECT lives_ok($$SELECT public.delete_quote((SELECT id FROM public."Quote" WHERE company_id = 'crud-company-a' LIMIT 1))$$, 'company admin deletes own unconverted estimate through the quote RPC');
SELECT lives_ok($$UPDATE public."Vehicle" SET model = 'Modelo alterado' WHERE id = 'crud-vehicle-a'$$, 'company admin updates own vehicle');
SELECT lives_ok($$DELETE FROM public."Vehicle" WHERE id = 'crud-vehicle-a'$$, 'company admin deletes own vehicle');
SELECT lives_ok($$UPDATE public."Client" SET name = 'Cliente A atualizado' WHERE id = 'crud-client-a'$$, 'company admin updates own client');
SELECT lives_ok($$DELETE FROM public."Client" WHERE id = 'crud-client-a'$$, 'company admin deletes own client');
SELECT lives_ok($$UPDATE public."CatalogItem" SET unit_price_cents = 1500 WHERE id = 'crud-catalog-a'$$, 'company admin updates service and stock catalog');
SELECT lives_ok($$DELETE FROM public."CatalogItem" WHERE id = 'crud-catalog-a'$$, 'company admin deletes own catalog item');
SELECT lives_ok($$UPDATE public."TeamMember" SET commission_percent = 10 WHERE id = 'crud-member-a'$$, 'company admin updates staff and commission settings');
SELECT lives_ok($$DELETE FROM public."TeamMember" WHERE id = 'crud-member-a'$$, 'company admin deletes own operational staff row');
SELECT lives_ok($$DELETE FROM public."Note" WHERE id = 'crud-note-a'$$, 'company admin deletes own notes');
SELECT is((SELECT count(*)::integer FROM public."Client" WHERE id = 'crud-client-b'), 0, 'company admin cannot read another tenant client');

SELECT * FROM finish();
ROLLBACK;
