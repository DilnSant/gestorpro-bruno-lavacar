BEGIN;

SELECT plan(10);

INSERT INTO public."Company" (id, name)
VALUES ('task6-company', 'Task 6 Test Company');

INSERT INTO auth.users (id, email)
VALUES ('88888888-8888-4888-8888-888888888888', 'task6-admin@example.test');

INSERT INTO public.profiles (id, display_name, role, company_id)
VALUES ('88888888-8888-4888-8888-888888888888', 'Task 6 Admin', 'company_admin', 'task6-company');

INSERT INTO public."Client" (id, company_id, name)
VALUES ('task6-client', 'task6-company', 'Task 6 Client');

INSERT INTO public."Vehicle" (id, company_id, client_id, plate, model)
VALUES ('task6-vehicle', 'task6-company', 'task6-client', 'QTE1234', 'Sedan');

INSERT INTO public."Quote" (
  id, company_id, quote_number, client_id, vehicle_id,
  client_name_snapshot, vehicle_plate_snapshot, vehicle_desc_snapshot, status
)
VALUES
  ('task6-approved', 'task6-company', 'ORC-9001', 'task6-client', 'task6-vehicle',
   'Task 6 Client', 'QTE1234', 'Sedan', 'approved'),
  ('task6-rejected', 'task6-company', 'ORC-9002', 'task6-client', 'task6-vehicle',
   'Task 6 Client', 'QTE1234', 'Sedan', 'rejected'),
  ('task6-empty', 'task6-company', 'ORC-9003', 'task6-client', 'task6-vehicle',
   'Task 6 Client', 'QTE1234', 'Sedan', 'approved');

INSERT INTO public."QuoteItem" (
  company_id, quote_id, type, description, quantity, unit_price_cents, position
)
VALUES ('task6-company', 'task6-approved', 'service', 'Lavagem', 1, 12000, 0);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888888', true);

SELECT throws_ok(
  $$UPDATE public."Quote" SET status = 'rejected' WHERE id = 'task6-approved'$$,
  '42501',
  NULL,
  'direct quote updates are denied'
);
SELECT throws_ok(
  $$INSERT INTO public."QuoteItem" (company_id, quote_id, type, description, unit_price_cents)
    VALUES ('task6-company', 'task6-approved', 'service', 'Forged', 100)$$,
  '42501',
  NULL,
  'direct quote item inserts are denied'
);
SELECT lives_ok(
  $$SELECT public.convert_quote_to_service_order('task6-approved')$$,
  'conversion creates an order atomically'
);
SELECT is(
  (SELECT from_quote_id FROM public."ServiceOrder" WHERE id = (
    SELECT converted_to FROM public."Quote" WHERE id = 'task6-approved'
  )),
  'task6-approved',
  'converted quote and service order have reciprocal links'
);
SELECT is(
  (SELECT total_amount_cents FROM public."ServiceOrder" WHERE id = (
    SELECT converted_to FROM public."Quote" WHERE id = 'task6-approved'
  )),
  12000,
  'converted order keeps the quote total in cents'
);
SELECT throws_ok(
  $$SELECT public.update_quote('task6-approved', '{"client_id":"task6-client","vehicle_id":"task6-vehicle","items":[]}')$$,
  '55000',
  NULL,
  'converted quote is immutable through its update RPC'
);
SELECT throws_ok(
  $$SELECT public.delete_quote('task6-approved')$$,
  '55000',
  NULL,
  'converted quote cannot be deleted'
);
SELECT throws_ok(
  $$SELECT public.convert_quote_to_service_order('task6-rejected')$$,
  '55000',
  NULL,
  'rejected quote cannot be converted'
);
SELECT throws_ok(
  $$SELECT public.convert_quote_to_service_order('task6-empty')$$,
  '55000',
  NULL,
  'empty quote cannot be converted'
);
SELECT is(
  (SELECT count(*)::integer FROM public."ServiceOrder" WHERE from_quote_id IN ('task6-rejected', 'task6-empty')),
  0,
  'failed conversions leave no partial service orders'
);

SELECT * FROM finish();
ROLLBACK;
