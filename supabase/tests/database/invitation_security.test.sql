BEGIN;

SELECT plan(33);

INSERT INTO public."Company" (id, name)
VALUES ('invite-security-a', 'Invite Security A'), ('invite-security-b', 'Invite Security B');
INSERT INTO public."TeamMember" (id, company_id, name, role, email, active)
VALUES
  ('invite-security-email-member', 'invite-security-a', 'Email member', 'Lavador', 'saved@example.test', true),
  ('invite-security-inactive-member', 'invite-security-a', 'Inactive member', 'Lavador', NULL, false),
  ('invite-security-other-member', 'invite-security-b', 'Other-company member', 'Lavador', NULL, true),
  ('invite-security-revalidate-member', 'invite-security-a', 'Revalidate member', 'Lavador', NULL, true),
  ('invite-security-orphan-member', 'invite-security-a', 'Orphan invite member', 'Lavador', NULL, true);

INSERT INTO auth.users (id, email, raw_app_meta_data)
VALUES
  ('b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'invite-admin-a@example.test', '{}'),
  ('b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2', 'invite-staff-unlinked@example.test', '{}'),
  ('b3b3b3b3-b3b3-43b3-83b3-b3b3b3b3b3b3', 'invite-staff-linked@example.test', '{}'),
  ('b4b4b4b4-b4b4-44b4-84b4-b4b4b4b4b4b4', 'revalidate@example.test', '{}'),
  ('b5b5b5b5-b5b5-45b5-85b5-b5b5b5b5b5b5', 'dilneysantos.developer@gmail.com', '{}'),
  ('b6b6b6b6-b6b6-46b6-86b6-b6b6b6b6b6b6', 'orphan-staff@example.test', '{}');

INSERT INTO public.profiles (id, display_name, role, company_id, is_active)
VALUES
  ('b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'Invite admin', 'company_admin', 'invite-security-a', true),
  ('b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2', 'Unlinked staff', 'staff', 'invite-security-a', true),
  ('b3b3b3b3-b3b3-43b3-83b3-b3b3b3b3b3b3', 'Linked staff', 'staff', 'invite-security-a', true),
  ('b5b5b5b5-b5b5-45b5-85b5-b5b5b5b5b5b5', 'Platform admin', 'platform_admin', NULL, true);

INSERT INTO public."TeamMember" (id, company_id, name, role, email, profile_id, active)
VALUES ('invite-security-linked-member', 'invite-security-a', 'Already linked member', 'Lavador', 'invite-staff-linked@example.test', 'b3b3b3b3-b3b3-43b3-83b3-b3b3b3b3b3b3', true);
INSERT INTO public."TeamMember" (id, company_id, name, role, email, active)
VALUES ('invite-security-member', 'invite-security-a', 'Unlinked member', 'Lavador', NULL, true);

SELECT ok(
  to_regclass('private.invitation_reservations') IS NOT NULL,
  'reservation rows are kept in the private schema'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_catalog.pg_indexes WHERE schemaname = 'private' AND indexname = 'invitation_reservations_team_member_active_uq'),
  'member reservation has a unique active/reconciliation index'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_catalog.pg_indexes WHERE schemaname = 'private' AND indexname = 'invitation_reservations_email_active_uq'),
  'normalized email reservation has a unique active/reconciliation index'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claim.sub', 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2', true);
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2"}', true);
SELECT is((SELECT private.current_app_role()), NULL, 'unlinked staff cannot resolve its role');
SELECT is((SELECT private.current_company_id()), NULL, 'unlinked staff cannot resolve its tenant');
SELECT is((SELECT count(*)::integer FROM public.profiles WHERE id = auth.uid()), 0, 'unlinked staff cannot read its profile row');
SELECT throws_ok(
  $$SELECT * FROM public.reserve_invitation(auth.uid(), 'staff', 'blocked@example.test', 'invite-security-member', NULL)$$,
  '42501', NULL, 'authenticated cannot execute the service-only reservation RPC'
);

RESET ROLE;
-- RESET ROLE does not reset custom JWT claim settings. Owner assertions and
-- fixture writes below must execute without an authenticated identity.
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT ok(
  NOT has_column_privilege('authenticated', 'public."TeamMember"', 'profile_id', 'INSERT'),
  'authenticated has no direct insert privilege on profile_id'
);
SELECT ok(
  NOT has_column_privilege('authenticated', 'public."TeamMember"', 'profile_id', 'UPDATE'),
  'authenticated has no direct update privilege on profile_id'
);
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL ROLE service_role;
SELECT is(
  (SELECT company_id FROM public.reserve_invitation(
    'b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'staff', 'new-staff@example.test', 'invite-security-member', NULL
  )),
  'invite-security-a',
  'staff reservation derives company from the authenticated company administrator'
);
SELECT throws_ok(
  $$SELECT * FROM public.reserve_invitation('b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2', 'staff', 'blocked-actor@example.test', 'unlinked-member', NULL)$$,
  '42501', NULL, 'a staff actor cannot reserve an invitation'
);
SELECT throws_ok(
  $$SELECT * FROM public.reserve_invitation('b5b5b5b5-b5b5-45b5-85b5-b5b5b5b5b5b5', 'staff', 'platform-staff@example.test', 'unlinked-member', NULL)$$,
  '42501', NULL, 'platform_admin cannot reserve a staff invitation'
);
SELECT is(
  (SELECT count(*)::integer FROM public.reserve_invitation('b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'staff', 'already-linked@example.test', 'invite-security-linked-member', NULL)),
  0, 'an already-linked member returns a controlled reservation conflict'
);
SELECT is(
  (SELECT count(*)::integer FROM public.reserve_invitation('b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'staff', 'another-email@example.test', 'invite-security-member', NULL)),
  0, 'a second reservation for the same member returns a controlled conflict even with a different email'
);
SELECT throws_ok(
  $$SELECT * FROM public.reserve_invitation('b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'staff', 'different@example.test', 'invite-security-email-member', NULL)$$,
  '23514', NULL, 'saved member email is revalidated by the reservation RPC'
);
SELECT throws_ok(
  $$SELECT * FROM public.reserve_invitation('b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'staff', 'other@example.test', 'invite-security-other-member', NULL)$$,
  '42501', NULL, 'a member from another company is rejected'
);
SELECT is(
  (SELECT count(*)::integer FROM public.reserve_invitation('b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'staff', 'inactive@example.test', 'invite-security-inactive-member', NULL)),
  0, 'an inactive member returns a controlled reservation conflict'
);
SELECT is(
  public.release_invitation_reservation('ffffffff-ffff-4fff-8fff-ffffffffffff', true, 'prepare'),
  false,
  'an operation cannot release a reservation owned by another token'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT is(
  (SELECT state FROM private.invitation_reservations WHERE team_member_id = 'invite-security-member' AND state = 'reserved'),
  'reserved',
  'the winning reservation remains intact after a foreign-token release attempt'
);
UPDATE private.invitation_reservations
SET created_at = clock_timestamp() - interval '2 seconds',
    expires_at = clock_timestamp() - interval '1 second'
WHERE team_member_id = 'invite-security-member' AND state = 'reserved';
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL ROLE service_role;
SELECT is(
  (SELECT company_id FROM public.reserve_invitation(
    'b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'staff', 'after-expiry@example.test', 'invite-security-member', NULL
  )),
  'invite-security-a',
  'a pre-Auth expired reservation can be reclaimed for the same member'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT is(
  (SELECT count(*)::integer FROM private.invitation_reservations WHERE team_member_id IS NULL AND state = 'expired'),
  1,
  'expired reservation is retired without changing a valid team link'
);

CREATE TEMP TABLE invitation_revalidation_fixture (
  fixture_name text PRIMARY KEY,
  operation_token uuid NOT NULL
) ON COMMIT DROP;
GRANT SELECT, INSERT ON invitation_revalidation_fixture TO service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL ROLE service_role;
INSERT INTO invitation_revalidation_fixture
SELECT 'staff-revalidation', r.operation_token
FROM public.reserve_invitation(
  'b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'staff',
  'revalidate@example.test', 'invite-security-revalidate-member', NULL
) AS r;
SELECT ok(
  EXISTS (SELECT 1 FROM invitation_revalidation_fixture),
  'revalidation fixture owns an operation token'
);
SELECT is(
  public.mark_invitation_auth_started((SELECT operation_token FROM invitation_revalidation_fixture)),
  true,
  'Auth intent can be marked only after reservation'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
UPDATE auth.users
SET raw_app_meta_data = jsonb_build_object(
  'invitation_operation_token', (SELECT operation_token::text FROM invitation_revalidation_fixture)
)
WHERE id = 'b4b4b4b4-b4b4-44b4-84b4-b4b4b4b4b4b4';
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL ROLE service_role;
SELECT is(
  public.record_invitation_auth_result(
    (SELECT operation_token FROM invitation_revalidation_fixture),
    'b4b4b4b4-b4b4-44b4-84b4-b4b4b4b4b4b4', 'created'
  ),
  true,
  'Auth result must match the private operation marker'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
UPDATE public."TeamMember"
SET active = false
WHERE id = 'invite-security-revalidate-member';
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL ROLE service_role;
SELECT throws_ok(
  $$SELECT public.finalize_staff_invitation(
    (SELECT operation_token FROM invitation_revalidation_fixture),
    'b4b4b4b4-b4b4-44b4-84b4-b4b4b4b4b4b4', 'Revalidated staff'
  )$$,
  '23514', NULL, 'finalization rejects a member deactivated after reservation'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
UPDATE public."TeamMember"
SET active = true, email = 'changed@example.test'
WHERE id = 'invite-security-revalidate-member';
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL ROLE service_role;
SELECT throws_ok(
  $$SELECT public.finalize_staff_invitation(
    (SELECT operation_token FROM invitation_revalidation_fixture),
    'b4b4b4b4-b4b4-44b4-84b4-b4b4b4b4b4b4', 'Revalidated staff'
  )$$,
  '23514', NULL, 'finalization rejects a member email changed after reservation'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT is(
  (SELECT state FROM private.invitation_reservations
   WHERE operation_token = (SELECT operation_token FROM invitation_revalidation_fixture)),
  'reserved',
  'failed revalidation leaves the member unlinked and the operation unconsumed'
);

-- A retained Auth identity is deliberately unprovisioned. Keep its operation
-- reserved for administrative reconciliation and prove it cannot resolve a tenant.
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SET LOCAL ROLE service_role;
INSERT INTO invitation_revalidation_fixture
SELECT 'auth-orphan', r.operation_token
FROM public.reserve_invitation(
  'b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1', 'staff',
  'orphan-staff@example.test', 'invite-security-orphan-member', NULL
) AS r;
SELECT is(
  public.mark_invitation_auth_started((SELECT operation_token FROM invitation_revalidation_fixture WHERE fixture_name = 'auth-orphan')),
  true,
  'orphan identity reservation records Auth intent before reconciliation'
);
SELECT is(
  public.mark_invitation_reconciliation(
    (SELECT operation_token FROM invitation_revalidation_fixture WHERE fixture_name = 'auth-orphan'),
    'finalize', 'auth_identity_retained', 'b6b6b6b6-b6b6-46b6-86b6-b6b6b6b6b6b6'
  ),
  true,
  'created Auth identity is retained for reconciliation without deleting it'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT set_config('request.jwt.claim.role', '', true);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT is(
  (SELECT state FROM private.invitation_reservations
   WHERE operation_token = (SELECT operation_token FROM invitation_revalidation_fixture WHERE fixture_name = 'auth-orphan')),
  'needs_reconciliation',
  'retained Auth identity keeps its reservation locked for reconciliation'
);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claim.sub', 'b6b6b6b6-b6b6-46b6-86b6-b6b6b6b6b6b6', true);
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"b6b6b6b6-b6b6-46b6-86b6-b6b6b6b6b6b6"}', true);
SELECT is((SELECT private.current_app_role()), NULL, 'orphan Auth identity cannot resolve an application role');
SELECT is((SELECT private.current_company_id()), NULL, 'orphan Auth identity cannot resolve a tenant');
SELECT is((SELECT count(*)::integer FROM public.profiles WHERE id = auth.uid()), 0, 'orphan Auth identity has no readable profile');

SELECT * FROM finish();
ROLLBACK;
