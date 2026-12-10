BEGIN;

SELECT plan(7);

INSERT INTO public."Company" (id, name)
VALUES ('storage-company-a', 'Storage A'), ('storage-company-b', 'Storage B');
INSERT INTO auth.users (id, email)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'storage-admin-a@example.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'storage-admin-b@example.test'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'storage-staff@example.test');
INSERT INTO public.profiles (id, display_name, role, company_id)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Admin A', 'company_admin', 'storage-company-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Admin B', 'company_admin', 'storage-company-b'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Staff A', 'staff', 'storage-company-a');
INSERT INTO public."Note" (id, company_id, title, type)
VALUES ('storage-note-b', 'storage-company-b', 'Private note', 'general');
INSERT INTO storage.objects (bucket_id, name)
VALUES
  ('bruno-private', 'storage-company-a/logos/logo.png'),
  ('bruno-private', 'storage-company-b/notes/storage-note-b/attachment.pdf');

SELECT is(
  (SELECT public FROM storage.buckets WHERE id = 'bruno-private'),
  false,
  'the Bruno bucket is private'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
SELECT is(
  (SELECT count(*)::integer FROM storage.objects
   WHERE name = 'storage-company-a/logos/logo.png'),
  1,
  'company admin reads its own logo'
);
SELECT is(
  (SELECT count(*)::integer FROM storage.objects
   WHERE name = 'storage-company-b/notes/storage-note-b/attachment.pdf'),
  0,
  'company admin cannot read another tenant note attachment'
);

SELECT set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true);
SELECT throws_ok(
  $$INSERT INTO storage.objects (bucket_id, name)
    VALUES ('bruno-private', 'storage-company-a/logos/forged.png')$$,
  '42501',
  NULL,
  'staff cannot upload a company logo'
);
SELECT is(
  (SELECT count(*)::integer FROM storage.objects
   WHERE name = 'storage-company-b/notes/storage-note-b/attachment.pdf'),
  0,
  'staff cannot read another company note attachment'
);

SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
SELECT is(
  (SELECT count(*)::integer FROM storage.objects
   WHERE name = 'storage-company-b/notes/storage-note-b/attachment.pdf'),
  1,
  'company admin reads its own note attachment'
);
SELECT is(
  has_schema_privilege('anon', 'private', 'USAGE'),
  false,
  'anonymous users cannot access private authorization helpers'
);

SELECT * FROM finish();
ROLLBACK;
