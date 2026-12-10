BEGIN;

SELECT plan(13);

INSERT INTO public."Company" (id, name)
VALUES ('task5-company', 'Task 5 Test Company'), ('task5-other-company', 'Other Test Company');

INSERT INTO auth.users (id, email)
VALUES
  ('55555555-5555-4555-8555-555555555555', 'task5-admin@example.test'),
  ('66666666-6666-4666-8666-666666666666', 'task5-staff-a@example.test'),
  ('77777777-7777-4777-8777-777777777777', 'task5-staff-b@example.test');

INSERT INTO public.profiles (id, display_name, role, company_id)
VALUES
  ('55555555-5555-4555-8555-555555555555', 'Task 5 Admin', 'company_admin', 'task5-company'),
  ('66666666-6666-4666-8666-666666666666', 'Task 5 Staff A', 'staff', 'task5-company'),
  ('77777777-7777-4777-8777-777777777777', 'Task 5 Staff B', 'staff', 'task5-company');

INSERT INTO public."Client" (id, company_id, name)
VALUES ('task5-client', 'task5-company', 'Task 5 Client');
INSERT INTO public."Vehicle" (id, company_id, client_id, plate, model)
VALUES ('task5-vehicle', 'task5-company', 'task5-client', 'TST1234', 'Hatch');
INSERT INTO public."Client" (id, company_id, name)
VALUES ('task5-other-client', 'task5-other-company', 'Other Client');
INSERT INTO public."Vehicle" (id, company_id, client_id, plate, model)
VALUES ('task5-other-vehicle', 'task5-other-company', 'task5-other-client', 'OTH1234', 'Sedan');
INSERT INTO public."TeamMember" (id, company_id, name, role, active)
VALUES ('task5-member', 'task5-company', 'Task 5 Worker', 'Lavador', true);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666666', true);

SELECT lives_ok(
  $$SELECT public.create_service_order(
    NULL,
    '{"company_id":"other-company","created_by_id":"forged-user","client_id":"task5-client","vehicle_id":"task5-vehicle","discount_cents":500,"responsible_ids":["task5-member"],"items":[{"type":"service","description":"Lavagem","quantity":1,"unit_price_cents":15990}]}'
  )$$,
  'staff can create an order through the transactional RPC'
);
SELECT is(
  (SELECT created_by_id FROM public."ServiceOrder" WHERE order_number = 'OS-0001'),
  '66666666-6666-4666-8666-666666666666',
  'order author comes from auth.uid'
);
SELECT is(
  (SELECT total_amount_cents FROM public."ServiceOrder" WHERE order_number = 'OS-0001'),
  15490,
  'order totals are recalculated in integer cents'
);
SELECT is(
  (SELECT count(*)::integer FROM public."ServiceOrderResponsible" WHERE service_order_id = (
    SELECT id FROM public."ServiceOrder" WHERE order_number = 'OS-0001'
  )),
  1,
  'responsibles are attached within the same company'
);
SELECT throws_ok(
  $$UPDATE public."ServiceOrder" SET status = 'completed' WHERE order_number = 'OS-0001'$$,
  '42501',
  NULL,
  'direct order updates are denied'
);
SELECT throws_ok(
  $$SELECT public.update_service_order(
    (SELECT id FROM public."ServiceOrder" WHERE order_number = 'OS-0001'),
    '{"client_id":"task5-client","vehicle_id":"task5-vehicle","items":[]}'
  )$$,
  '42501',
  NULL,
  'staff cannot update orders through RPC'
);
SELECT throws_ok(
  $$SELECT public.delete_service_order(
    (SELECT id FROM public."ServiceOrder" WHERE order_number = 'OS-0001')
  )$$,
  '42501',
  NULL,
  'staff cannot delete orders through RPC'
);
SELECT throws_ok(
  $$SELECT public.create_service_order(
    'other-company',
    '{"client_id":"task5-client","vehicle_id":"task5-vehicle","items":[]}'
  )$$,
  '42501',
  NULL,
  'staff cannot forge another tenant'
);

SELECT set_config('request.jwt.claim.sub', '77777777-7777-4777-8777-777777777777', true);
SELECT is(
  (SELECT count(*)::integer FROM public."ServiceOrder"),
  0,
  'staff cannot read another staff member order'
);
SELECT is(
  (SELECT count(*)::integer FROM public."ServiceOrderItem"),
  0,
  'staff cannot read another staff member order items'
);
SELECT throws_ok(
  $$DELETE FROM public."ServiceOrderItem" WHERE service_order_id = (
    SELECT id FROM public."ServiceOrder" WHERE order_number = 'OS-0001'
  )$$,
  '42501',
  NULL,
  'direct item mutations are denied'
);
SELECT is(
  (SELECT order_number FROM public.create_service_order(
    NULL,
    '{"client_id":"task5-client","vehicle_id":"task5-vehicle","items":[{"type":"part","description":"Cera","quantity":1,"unit_price_cents":2000}]}'
  )),
  'OS-0002',
  'order numbers increment across staff-created documents'
);
SELECT throws_ok(
  $$SELECT public.create_service_order(
    NULL,
    '{"client_id":"task5-client","vehicle_id":"task5-other-vehicle","items":[{"type":"service","description":"Invalido","quantity":1,"unit_price_cents":1000}]}'
  )$$,
  '23503',
  NULL,
  'client and vehicle must belong to the same company'
);

SELECT * FROM finish();
ROLLBACK;
