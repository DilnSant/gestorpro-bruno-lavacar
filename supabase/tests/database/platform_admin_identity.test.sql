BEGIN;

SELECT plan(11);

SELECT has_function('private', 'platform_admin_email', ARRAY[]::text[], 'canonical platform administrator email helper exists');
SELECT has_function('private', 'is_canonical_platform_admin', ARRAY['uuid'], 'canonical identity predicate exists');
SELECT has_function('private', 'prevent_unauthorized_platform_admin', ARRAY[]::text[], 'platform role guard trigger function exists');
SELECT has_trigger('public', 'profiles', 'trg_profiles_platform_admin_guard', 'profiles reject unauthorized platform role assignment');
SELECT ok(
  NOT has_function_privilege('authenticated', 'private.is_canonical_platform_admin(uuid)', 'EXECUTE'),
  'authenticated clients cannot query arbitrary canonical-admin identities'
);

INSERT INTO auth.users (id, email)
VALUES
  ('56565656-5656-4656-8656-565656565656', 'dilneysantos.developer@gmail.com'),
  ('67676767-6767-4767-8767-676767676767', 'other-platform-admin@example.test');
INSERT INTO public."Company" (id, name) VALUES ('identity-test-company', 'Identity Test Company');
INSERT INTO public.profiles (id, display_name, role, company_id, is_active)
VALUES ('67676767-6767-4767-8767-676767676767', 'Other User', 'company_admin', 'identity-test-company', true);

SELECT lives_ok(
  $$INSERT INTO public.profiles (id, display_name, role, company_id, is_active)
    VALUES ('56565656-5656-4656-8656-565656565656', 'Canonical Platform Admin', 'platform_admin', NULL, true)$$,
  'canonical Auth identity can hold the platform_admin role'
);
SELECT throws_ok(
  $$INSERT INTO public.profiles (id, display_name, role, company_id, is_active)
    VALUES ('67676767-6767-4767-8767-676767676767', 'Forged Platform Admin', 'platform_admin', NULL, true)$$,
  '42501', NULL,
  'noncanonical Auth identity cannot be assigned platform_admin'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '56565656-5656-4656-8656-565656565656', true);
SELECT is(private.current_app_role(), 'platform_admin', 'canonical active identity receives platform role');
SELECT throws_ok(
  $$UPDATE public.profiles SET role = 'platform_admin', company_id = NULL
    WHERE id = '67676767-6767-4767-8767-676767676767'$$,
  '42501', NULL,
  'authenticated platform admin cannot directly elevate another user'
);

RESET ROLE;
UPDATE public.profiles SET is_active = false WHERE id = '56565656-5656-4656-8656-565656565656';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '56565656-5656-4656-8656-565656565656', true);
SELECT is(private.current_app_role(), NULL::text, 'inactive canonical profile has no effective platform role');

RESET ROLE;
UPDATE public.profiles SET is_active = true WHERE id = '56565656-5656-4656-8656-565656565656';
UPDATE auth.users SET email = 'changed-identity@example.test' WHERE id = '56565656-5656-4656-8656-565656565656';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '56565656-5656-4656-8656-565656565656', true);
SELECT is(private.current_app_role(), NULL::text, 'stored platform_admin role is ineffective when Auth email is noncanonical');

SELECT * FROM finish();
ROLLBACK;
