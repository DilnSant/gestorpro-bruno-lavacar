BEGIN;

SELECT plan(18);

INSERT INTO public."Company" (id, name)
VALUES ('team-access-a', 'Team Access A'), ('team-access-b', 'Team Access B');
INSERT INTO auth.users (id, email)
VALUES
  ('67676767-6767-4676-8676-676767676767', 'team-admin@example.test'),
  ('78787878-7878-4787-8787-787878787878', 'team-staff-a@example.test'),
  ('89898989-8989-4898-8989-898989898989', 'team-staff-b@example.test');
INSERT INTO public.profiles (id, display_name, role, company_id)
VALUES
  ('67676767-6767-4676-8676-676767676767', 'Team Admin', 'company_admin', 'team-access-a'),
  ('78787878-7878-4787-8787-787878787878', 'Team A', 'staff', 'team-access-a'),
  ('89898989-8989-4898-8989-898989898989', 'Team B', 'staff', 'team-access-b');
INSERT INTO public."TeamMember" (id, company_id, name, role, profile_id)
VALUES ('linked-staff-a', 'team-access-a', 'Team A', 'Lavador', '78787878-7878-4787-8787-787878787878');
INSERT INTO public."Client" (id, company_id, name)
VALUES ('access-client-a', 'team-access-a', 'Client A'), ('access-client-b', 'team-access-b', 'Client B');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claim.sub', '67676767-6767-4676-8676-676767676767', true);
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"67676767-6767-4676-8676-676767676767"}', true);
SELECT is((SELECT private.current_app_role()), 'company_admin', 'active company administrator resolves the administrative role');
SELECT is((SELECT private.current_company_id()), 'team-access-a', 'active company administrator resolves its tenant');
SELECT is((SELECT count(*)::integer FROM public."Client"), 1, 'company administrator reads only its own tenant data');
SELECT throws_ok(
  $$INSERT INTO public."TeamMember" (company_id, name, role, profile_id)
    VALUES ('team-access-a', 'Cross Company', 'Lavador', '89898989-8989-4898-8989-898989898989')$$,
  '42501', NULL, 'authenticated cannot write profile_id directly'
);

SELECT throws_ok(
  $$UPDATE public."TeamMember" SET profile_id = NULL WHERE id = 'linked-staff-a'$$,
  '42501', NULL, 'authenticated cannot clear a team profile link directly'
);

RESET ROLE;
-- RESET ROLE changes the SQL role only. Clear JWT GUCs before owner fixtures.
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok(
  $$INSERT INTO public."TeamMember" (company_id, name, role, profile_id)
    VALUES ('team-access-a', 'Cross Company', 'Lavador', '89898989-8989-4898-8989-898989898989')$$,
  '23503', NULL, 'composite FK rejects a profile from a different company'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claim.sub', '78787878-7878-4787-8787-787878787878', true);
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"78787878-7878-4787-8787-787878787878"}', true);
SELECT is((SELECT private.current_app_role()), 'staff', 'active linked staff resolves the staff role');
SELECT is((SELECT private.current_company_id()), 'team-access-a', 'active linked staff resolves only its own tenant');
SELECT is((SELECT count(*)::integer FROM public."Client"), 1, 'linked staff reads only the active linked tenant');

SELECT set_config('request.jwt.claim.sub', '89898989-8989-4898-8989-898989898989', true);
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"89898989-8989-4898-8989-898989898989"}', true);
SELECT is((SELECT private.current_app_role()), NULL, 'unlinked staff cannot resolve an application role');
SELECT is((SELECT private.current_company_id()), NULL, 'unlinked staff cannot resolve a tenant');
SELECT is((SELECT count(*)::integer FROM public.profiles WHERE id = auth.uid()), 0, 'unlinked staff cannot read its profile row');
SELECT is((SELECT count(*)::integer FROM public."Client"), 0, 'unlinked staff cannot read tenant business rows directly');

RESET ROLE;
-- Owner-side setup must not inherit the last authenticated JWT identity.
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
UPDATE public."TeamMember" SET active = false WHERE id = 'linked-staff-a';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claim.sub', '78787878-7878-4787-8787-787878787878', true);
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"78787878-7878-4787-8787-787878787878"}', true);
SELECT is((SELECT private.current_app_role()), NULL, 'inactive operational member loses the staff role');
SELECT is((SELECT private.current_company_id()), NULL, 'inactive operational member loses tenant resolution');

RESET ROLE;
-- RESET ROLE leaves custom request.jwt.claim.* settings intact.
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
-- This owner fixture intentionally carries the administrator identity because
-- the production trigger checks company scope even for owner-side SQL writes.
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claim.sub', '67676767-6767-4676-8676-676767676767', true);
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"67676767-6767-4676-8676-676767676767"}', true);
UPDATE public."TeamMember" SET active = true WHERE id = 'linked-staff-a';
DELETE FROM public."TeamMember" WHERE id = 'linked-staff-a';
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT is((SELECT is_active FROM public.profiles WHERE id = '78787878-7878-4787-8787-787878787878'), false, 'owner confirms deleting a linked operational member deactivates its staff profile');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claim.sub', '78787878-7878-4787-8787-787878787878', true);
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"78787878-7878-4787-8787-787878787878"}', true);
SELECT is((SELECT count(*)::integer FROM public.profiles WHERE id = auth.uid()), 0, 'RLS continues to hide the deactivated staff profile after deletion');
SELECT is((SELECT private.current_app_role()), NULL, 'deleted linked member cannot restore staff access');

SELECT * FROM finish();
ROLLBACK;
