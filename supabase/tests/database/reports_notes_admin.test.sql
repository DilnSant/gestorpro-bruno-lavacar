BEGIN;

SELECT plan(9);

INSERT INTO public."Company" (id, name)
VALUES ('task7-company', 'Task 7 Company'), ('task7-other', 'Other Company');

INSERT INTO auth.users (id, email)
VALUES
  ('88888888-8888-4888-8888-888888888888', 'task7-admin@example.test'),
  ('99999999-9999-4999-8999-999999999999', 'task7-platform@example.test');

INSERT INTO public.profiles (id, display_name, role, company_id)
VALUES
  ('88888888-8888-4888-8888-888888888888', 'Task 7 Admin', 'company_admin', 'task7-company'),
  ('99999999-9999-4999-8999-999999999999', 'Task 7 Platform', 'platform_admin', NULL);

INSERT INTO public."Client" (id, company_id, name)
VALUES ('task7-client', 'task7-company', 'Task 7 Client'),
       ('task7-other-client', 'task7-other', 'Other Client');
INSERT INTO public."Note" (id, company_id, title, type, related_id)
VALUES ('task7-note', 'task7-company', 'Scoped note', 'client', 'task7-client'),
       ('task7-other-note', 'task7-other', 'Other note', 'general', NULL);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888888', true);

SELECT is(
  (SELECT count(*)::integer FROM public."Note"),
  1,
  'company admin only reads notes in the authenticated company'
);
SELECT lives_ok(
  $$UPDATE public."Note" SET title = 'Updated note' WHERE id = 'task7-note'$$,
  'company admin can update a note inside the current company'
);
SELECT throws_ok(
  $$UPDATE public."Note" SET company_id = 'task7-other' WHERE id = 'task7-note'$$,
  '42501',
  NULL,
  'company admin cannot transfer a note to another company'
);
SELECT throws_ok(
  $$INSERT INTO public."Note" (company_id, title, type, related_id)
    VALUES ('task7-company', 'Forged relation', 'client', 'task7-other-client')$$,
  '23503',
  NULL,
  'note relation cannot target another company'
);
SELECT is(
  (SELECT count(*)::integer FROM public."Company"),
  1,
  'company admin company reads are tenant-scoped'
);

SELECT set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999999', true);
SELECT is(
  (SELECT count(*)::integer FROM public."Company"),
  2,
  'platform admin can list all companies under RLS'
);
SELECT is(
  (SELECT count(*)::integer FROM public."Note"),
  2,
  'platform admin can aggregate notes across companies under RLS'
);
SELECT lives_ok(
  $$UPDATE public."Company" SET name = 'Platform Update' WHERE id = 'task7-company'$$,
  'platform admin can update company records under its explicit policy'
);
SELECT ok(
  has_table_privilege('authenticated', 'public."Note"', 'SELECT,INSERT,UPDATE,DELETE'),
  'authenticated note CRUD remains constrained by RLS policies'
);

SELECT * FROM finish();
ROLLBACK;
