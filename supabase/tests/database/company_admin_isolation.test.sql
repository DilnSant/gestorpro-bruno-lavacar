BEGIN;

SELECT plan(15);

SELECT has_column('public', 'profiles', 'is_active', 'trusted profile status is stored on the existing identity record');
SELECT has_column('public', 'TeamMember', 'email', 'team member can store an optional contact email');
SELECT has_column('public', 'TeamMember', 'profile_id', 'team access links to the existing Auth profile');

INSERT INTO public."Company" (id, name)
VALUES ('company-admin-a', 'Company Admin A'), ('company-admin-b', 'Company Admin B');

INSERT INTO auth.users (id, email)
VALUES
  ('12121212-1212-4212-8212-121212121212', 'company-admin-a@example.test'),
  ('23232323-2323-4232-8232-232323232323', 'company-admin-b@example.test'),
  ('34343434-3434-4434-8434-343434343434', 'dilneysantos.developer@gmail.com');

INSERT INTO public.profiles (id, display_name, role, company_id)
VALUES
  ('12121212-1212-4212-8212-121212121212', 'Company Admin A', 'company_admin', 'company-admin-a'),
  ('23232323-2323-4232-8232-232323232323', 'Company Admin B', 'company_admin', 'company-admin-b'),
  ('34343434-3434-4434-8434-343434343434', 'Platform Admin', 'platform_admin', NULL);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '12121212-1212-4212-8212-121212121212', true);

SELECT is(
  (SELECT count(*)::integer FROM public."Company"),
  1,
  'company administrator can read only its own company'
);
SELECT is(
  (SELECT count(*)::integer FROM public.profiles),
  1,
  'company administrator cannot enumerate other profiles'
);
SELECT is((SELECT is_active FROM public.profiles WHERE id = auth.uid()), true, 'company administrator profile is active by default');
SELECT throws_ok(
  $$UPDATE public.profiles SET role = 'platform_admin', company_id = NULL WHERE id = auth.uid()$$,
  '42501', NULL,
  'company administrator cannot promote or detach its own profile'
);
SELECT throws_ok(
  $$INSERT INTO public.profiles (id, display_name, role, company_id)
    VALUES ('45454545-4545-4545-8545-454545454545', 'Forged Admin', 'company_admin', 'company-admin-b')$$,
  '42501', NULL,
  'company administrator cannot create or assign an administrator profile'
);
SELECT lives_ok(
  $$UPDATE public."Company" SET name = 'Updated Company Admin A' WHERE id = 'company-admin-a'$$,
  'company administrator can edit its company operating details'
);
SELECT throws_ok(
  $$UPDATE public."Company" SET status = 'inactive' WHERE id = 'company-admin-a'$$,
  '42501', NULL,
  'company administrator cannot change platform-controlled company lifecycle'
);
UPDATE public."Company" SET name = 'Cross Tenant Change' WHERE id = 'company-admin-b';
SELECT is(
  (SELECT name FROM public."Company" WHERE id = 'company-admin-b'),
  NULL,
  'company administrator cannot mutate another company through a forged ID'
);

SELECT set_config('request.jwt.claim.sub', '34343434-3434-4434-8434-343434343434', true);
SELECT is((SELECT count(*)::integer FROM public."Company"), 2, 'platform administrator retains global company visibility');
SELECT is((SELECT private.current_company_id()), NULL, 'platform identity has no tenant-scoped company authority');

RESET ROLE;
UPDATE public.profiles SET is_active = false WHERE id = '12121212-1212-4212-8212-121212121212';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '12121212-1212-4212-8212-121212121212', true);
SELECT is((SELECT private.current_app_role()), NULL, 'inactive company administrator loses trusted role despite an existing JWT');
SELECT is((SELECT private.current_company_id()), NULL, 'inactive company administrator cannot resolve a tenant');

SELECT * FROM finish();
ROLLBACK;
