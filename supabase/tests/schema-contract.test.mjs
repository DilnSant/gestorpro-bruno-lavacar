import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const schema = await readFile(
  new URL('../schema_bruno_lavacar.sql', import.meta.url),
  'utf8',
);
const storageTests = await readFile(
  new URL('./database/storage.test.sql', import.meta.url),
  'utf8',
);
const platformLifecycleMigration = await readFile(
  new URL('../migrations/20261222230000_platform_company_lifecycle.sql', import.meta.url),
  'utf8',
);
const inviteAdminIndex = await readFile(
  new URL('../functions/invite-admin/index.ts', import.meta.url),
  'utf8',
);
const inviteStaffIndex = await readFile(
  new URL('../functions/invite-staff/index.ts', import.meta.url),
  'utf8',
);
const adminLifecycleAndTeamMigration = await readFile(
  new URL('../migrations/20261224015448_admin_lifecycle_and_team_access.sql', import.meta.url),
  'utf8',
);
const canonicalPlatformMigration = await readFile(
  new URL('../migrations/20261227_canonical_platform_admin_identity.sql', import.meta.url),
  'utf8',
);

test('keeps existing profile activation states behind an explicit migration backfill gate', () => {
  assert.match(adminLifecycleAndTeamMigration, /ADD COLUMN IF NOT EXISTS is_active boolean;/);
  assert.match(adminLifecycleAndTeamMigration, /WHERE is_active IS NULL/);
  assert.match(adminLifecycleAndTeamMigration, /UPDATE public\.profiles\s+SET is_active = true\s+WHERE is_active IS NULL;/);
  assert.match(adminLifecycleAndTeamMigration, /RAISE EXCEPTION[\s\S]*mapeamento aprovado da fonte histórica de ativação/);
  assert.match(adminLifecycleAndTeamMigration, /ALTER COLUMN is_active SET DEFAULT true,/);
  assert.match(adminLifecycleAndTeamMigration, /ALTER COLUMN is_active SET NOT NULL/);
  assert.doesNotMatch(adminLifecycleAndTeamMigration, /ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true/);
});

test('creates every business table with trusted profile records', () => {
  for (const table of [
    'Company',
    'Client',
    'Vehicle',
    'CatalogItem',
    'TeamMember',
    'Upload',
    'Note',
    'Quote',
    'QuoteItem',
    'ServiceOrder',
    'ServiceOrderItem',
    'ServiceOrderResponsible',
  ]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS public\\."${table}"`));
  }

  assert.match(schema, /CREATE TABLE IF NOT EXISTS public\.profiles/);
  assert.match(schema, /created_by_id/);
  assert.match(schema, /Supabase Auth replaces Prisma User/);
  assert.match(schema, /REVOKE ALL ON TABLE public\."User"/);
  assert.doesNotMatch(schema, /CREATE TABLE IF NOT EXISTS public\."User"/);
});

test('defines tenant authorization, transactional RPCs, and protected storage', () => {
  assert.match(schema, /Existing business schema detected/);
  assert.match(schema, /FUNCTION public\.create_client_with_vehicle\(p_input jsonb\)/);

  for (const helper of ['current_app_role', 'current_company_id', 'is_platform_admin']) {
    assert.match(schema, new RegExp(`FUNCTION private\\.${helper}\\(`));
  }

  for (const rpc of [
    'create_service_order',
    'create_quote',
    'update_quote',
    'delete_quote',
    'recalculate_service_order_totals',
    'recalculate_quote_totals',
    'convert_quote_to_service_order',
  ]) {
    assert.match(schema, new RegExp(`FUNCTION public\\.${rpc}\\(`));
  }

  assert.match(schema, /pg_advisory_xact_lock/);
  assert.match(schema, /DEFERRABLE INITIALLY DEFERRED/);
  assert.match(schema, /INSERT INTO storage\.buckets/);
  assert.match(schema, /public = false/);
  assert.match(schema, /CREATE POLICY bruno_private_read\s+ON storage\.objects/);
});

test('supports platform company lifecycle without granting tenants status control', () => {
  assert.match(schema, /trade_name text/);
  assert.match(schema, /legal_name text/);
  assert.match(schema, /status text NOT NULL DEFAULT 'active'/);
  assert.match(schema, /deleted_at timestamptz/);
  assert.match(schema, /company_cnpj_digits_unique/);
  assert.match(schema, /c\.status = 'active'/);
  assert.match(schema, /CREATE TRIGGER trg_company_platform_fields/);
  assert.match(platformLifecycleMigration, /ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'/);
  assert.match(platformLifecycleMigration, /company_cnpj_digits_unique/);
  assert.match(platformLifecycleMigration, /Há empresas com CNPJ duplicado após normalização/);
  assert.match(platformLifecycleMigration, /c\.status = 'active'/);
  assert.match(platformLifecycleMigration, /NEW\.status IS DISTINCT FROM OLD\.status/);
  assert.match(platformLifecycleMigration, /NEW\.deleted_at IS DISTINCT FROM OLD\.deleted_at/);
});

test('exposes service-order transaction RPCs and blocks direct child writes', () => {
  for (const rpc of [
    'update_service_order',
    'transition_service_order',
    'delete_service_order',
  ]) {
    assert.match(schema, new RegExp(`FUNCTION public\\.${rpc}\\(`));
  }
  assert.match(schema, /FUNCTION public\.create_service_order\(\s*p_company_id text,\s*p_input jsonb\s*\)/);
  assert.match(schema, /FUNCTION public\.create_quote\(\s*p_company_id text,\s*p_input jsonb\s*\)/);
  assert.match(schema, /converted_to text/);
  assert.match(schema, /quote_converted_order_same_company_fk/);
  assert.match(schema, /REVOKE ALL ON TABLE[\s\S]{0,800}public\."ServiceOrderItem"/);
  assert.match(schema, /GRANT SELECT ON TABLE[\s\S]{0,80}public\."Quote"/);
  const businessWriteGrants = schema.match(
    /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE([\s\S]*?)TO authenticated;/,
  )?.[1];
  assert.ok(businessWriteGrants);
  assert.doesNotMatch(businessWriteGrants, /Quote/);
  const writeGrants = schema.match(
    /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE([\s\S]*?)TO authenticated;/,
  )?.[1];
  assert.ok(writeGrants);
  assert.doesNotMatch(writeGrants, /ServiceOrder/);
  const readOnlyOrderGrants = schema.match(
    /GRANT SELECT ON TABLE[\s\S]{0,500}public\."ServiceOrderItem"[\s\S]{0,100}TO authenticated;/,
  )?.[0];
  assert.ok(readOnlyOrderGrants);
});

test('enforces tenant-safe note relations and explicit company update checks', () => {
  assert.match(schema, /FUNCTION private\.validate_note_related_scope\(\)/);
  assert.match(schema, /CREATE TRIGGER trg_note_related_scope/);
  assert.match(schema, /c\.id = NEW\.related_id AND c\.company_id = NEW\.company_id/);
  assert.match(schema, /v\.id = NEW\.related_id AND v\.company_id = NEW\.company_id/);
  assert.match(schema, /so\.id = NEW\.related_id AND so\.company_id = NEW\.company_id/);
  assert.match(
    schema,
    /CREATE POLICY company_update_admin[\s\S]*?FOR UPDATE[\s\S]*?USING \([\s\S]*?\)[\s\S]*?WITH CHECK \(/,
  );
  assert.match(
    schema,
    /CREATE POLICY notes_manage_admin[\s\S]*?FOR ALL[\s\S]*?USING \([\s\S]*?\)[\s\S]*?WITH CHECK \(/,
  );
  assert.doesNotMatch(schema, /CREATE\s+(?:OR REPLACE\s+)?VIEW\s/i);
});

test('scopes private Storage objects to authorized company resources', () => {
  assert.match(schema, /IF v_resource = 'notes'/);
  assert.match(schema, /n\.id = v_resource_id\s+AND n\.company_id = v_company_id/);
  assert.match(schema, /'image\/gif'/);
  assert.match(schema, /'text\/csv'/);
  assert.match(storageTests, /company admin cannot read another tenant note attachment/);
  assert.match(storageTests, /staff cannot upload a company logo/);
  assert.match(storageTests, /the Bruno bucket is private/);
});


test('binds platform administration to the single active canonical Auth identity', () => {
  const migration = readFileSync(
    new URL('../migrations/20261227_canonical_platform_admin_identity.sql', import.meta.url),
    'utf8',
  );
  for (const source of [schema, migration]) {
    assert.match(source, /dilneysantos\.developer@gmail\.com/);
    assert.match(source, /lower\(btrim\(u\.email\)\)/);
    assert.match(source, /p\.is_active IS TRUE/);
    assert.match(source, /CREATE OR REPLACE FUNCTION private\.is_canonical_platform_admin/);
    assert.match(source, /CREATE OR REPLACE FUNCTION private\.prevent_unauthorized_platform_admin/);
    assert.match(source, /CREATE TRIGGER trg_profiles_platform_admin_guard/);
    assert.match(source, /REVOKE ALL ON FUNCTION private\.is_canonical_platform_admin\(uuid\) FROM PUBLIC, anon, authenticated/);
  }
  assert.match(schema, /CREATE OR REPLACE FUNCTION private\.current_app_role\(\)[\s\S]*?private\.is_canonical_platform_admin\(p\.id\)/);
  assert.match(migration, /WHEN \(SELECT auth\.uid\(\)\) IS NULL THEN p_user_id/);
  assert.match(migration, /WHEN \(SELECT auth\.uid\(\)\) IS NULL THEN p_user_id[\s\S]*?ELSE \(SELECT auth\.uid\(\)\)/);
  assert.match(schema, /GRANT SELECT ON TABLE public\.profiles TO authenticated/);
  assert.doesNotMatch(schema, /GRANT [^;]*\bUPDATE\b[^;]*public\.profiles[^;]*TO authenticated/i);
  assert.match(migration, /private\.platform_admin_email\(\)/);
  assert.match(schema, /private\.platform_admin_email\(\)/);
  assert.doesNotMatch(migration, /\b(?:DELETE FROM|UPDATE public\.profiles|DROP TABLE)\b/i);
});

test('allows administrator invitations only to active non-archived companies', () => {
  assert.match(inviteAdminIndex, /\.is\('deleted_at', null\)/);
  assert.match(inviteAdminIndex, /\.eq\('status',\s*'active'\)/);
  assert.match(adminLifecycleAndTeamMigration, /c\.status = 'active'/);
});

function assertContains(source, pattern, description) {
  assert.ok(pattern.test(source), `${description} is missing`);
}

function assertNotContains(source, pattern, description) {
  assert.ok(!pattern.test(source), `${description} must not be present`);
}

test('defines exclusive invitation reservations in the migration and bootstrap', () => {
  for (const source of [schema, adminLifecycleAndTeamMigration]) {
    assertContains(source, /CREATE TABLE(?: IF NOT EXISTS)? private\.invitation_reservations/, 'private reservation table');
    assertContains(source, /CREATE UNIQUE INDEX(?: IF NOT EXISTS)? invitation_reservations_team_member_active_uq/, 'unique member reservation index');
    assertContains(source, /CREATE UNIQUE INDEX(?: IF NOT EXISTS)? invitation_reservations_email_active_uq/, 'unique email reservation index');
    assertContains(source, /state IN \('reserved',\s*'needs_reconciliation'\)/, 'blocking reservation states');
    assertContains(source, /clock_timestamp\(\)\s*\+\s*interval '10 minutes'/, 'database-controlled reservation TTL');
    assertContains(source, /team_member_id,\s*company_id[\s\S]*?REFERENCES public\."TeamMember"\s*\(id,\s*company_id\)/, 'composite member/company foreign key');
  }
});

test('exposes invitation transactions only through hardened service RPCs', () => {
  const functions = [
    'reserve_invitation',
    'mark_invitation_auth_started',
    'record_invitation_auth_result',
    'finalize_staff_invitation',
    'finalize_company_admin_invitation',
    'verify_invitation_finalized',
    'release_invitation_reservation',
    'mark_invitation_reconciliation',
  ];
  for (const source of [schema, adminLifecycleAndTeamMigration]) {
    for (const name of functions) {
      assertContains(source, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(`), `${name} RPC`);
      assertContains(source, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([\\s\\S]*?FROM PUBLIC, anon, authenticated`), `${name} execution revoke`);
      assertContains(source, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([\\s\\S]*?TO service_role`), `${name} service-role grant`);
    }
    assertContains(source, /SET search_path = ''/, 'empty SECURITY DEFINER search_path');
    assertContains(source, /auth\.role\(\)[\s\S]{0,40}service_role/, 'database service-role assertion');
    assertContains(source, /incompatible invitation reservation/, 'incompatible-object definition guard');
  }
});

test('final invitation RPCs revalidate operation identity and commit profile plus team link together', () => {
  for (const source of [schema, adminLifecycleAndTeamMigration]) {
    assertContains(source, /record_invitation_auth_result\(\s*p_operation_token uuid,\s*p_auth_user_id uuid,\s*p_identity_source text/s, 'identity source argument in Auth result RPC');
    assertContains(source, /raw_app_meta_data\s*->>\s*'invitation_operation_token'/, 'service-only Auth operation marker');
    assertContains(source, /CREATE OR REPLACE FUNCTION public\.finalize_staff_invitation\([\s\S]*?ON CONFLICT \(id\) DO UPDATE[\s\S]*?UPDATE public\."TeamMember" AS tm[\s\S]*?SET profile_id = p_auth_user_id[\s\S]*?state = 'consumed'/, 'transactional staff profile, link, and reservation consumption');
    assertContains(source, /v_member_active IS NOT TRUE[\s\S]*?v_reservation\.email_normalized/, 'final transaction checks current member activity and saved e-mail');
    assertContains(source, /completed_team_member_id IS NOT NULL[\s\S]*?tm\.active IS TRUE/, 'lost-response verification requires the actual active team link');
    assertContains(source, /unexpected overloaded invitation RPC definition/, 'migration rejects incompatible invitation RPC overloads');
  }
});

test('staff and company-admin Edge Functions retain Auth identities for reconciliation without unsafe deletion', () => {
  for (const [name, source] of [['invite-staff', inviteStaffIndex], ['invite-admin', inviteAdminIndex]]) {
    assertContains(source, /createAndInviteAuthIdentity\(adminClient\.auth\.admin/, `${name} operation-owned Auth creation`);
    assertContains(source, /record_invitation_auth_result[\s\S]*?p_identity_source:\s*identitySource/, `${name} persists the Auth identity source`);
    assertContains(source, /mark_invitation_reconciliation/, `${name} records identities requiring administrative reconciliation`);
    assert.doesNotMatch(source, /deleteUser\s*\(/, `${name} never deletes an Auth identity automatically`);
    assert.doesNotMatch(source, /getUserById\s*\(/, `${name} does not rely on a racy Auth state check before deletion`);
  }
});

test('staff role and tenant require a same-company active team link', () => {
  const functionBody = (source, helper) => {
    const matches = [...source.matchAll(
      new RegExp(`CREATE OR REPLACE FUNCTION private\\.${helper}\\([\\s\\S]*?AS \\$function\\$([\\s\\S]*?)\\$function\\$;`, 'g'),
    )];
    return matches.at(-1)?.[1];
  };
  for (const [sourceName, source] of [
    ['bootstrap', schema],
    ['team migration', adminLifecycleAndTeamMigration],
    ['canonical migration', canonicalPlatformMigration],
  ]) {
    const roleBody = functionBody(source, 'current_app_role');
    assert.ok(roleBody, `${sourceName} current_app_role definition should exist`);
    assertContains(roleBody, /tm\.profile_id\s*=\s*p\.id/, `${sourceName} role profile link`);
    assertContains(roleBody, /tm\.company_id\s*=\s*p\.company_id/, `${sourceName} role same-company check`);
    assertContains(roleBody, /tm\.active\s+IS TRUE/, `${sourceName} role active-member check`);
    assertNotContains(roleBody, /NOT EXISTS\s*\(\s*SELECT 1 FROM public\."TeamMember"/, `${sourceName} unlinked-staff bypass`);
  }
  for (const [sourceName, source] of [['bootstrap', schema], ['team migration', adminLifecycleAndTeamMigration]]) {
    for (const helper of ['current_app_role', 'current_company_id']) {
      const body = functionBody(source, helper);
      assert.ok(body, `${sourceName} ${helper} definition should exist`);
      assertContains(body, /tm\.profile_id\s*=\s*p\.id/, `${sourceName} ${helper} profile link`);
      assertContains(body, /tm\.company_id\s*=\s*p\.company_id/, `${sourceName} ${helper} same-company check`);
      assertContains(body, /tm\.active\s+IS TRUE/, `${sourceName} ${helper} active-member check`);
      assertNotContains(body, /NOT EXISTS\s*\(\s*SELECT 1 FROM public\."TeamMember"/, `${sourceName} ${helper} unlinked-staff bypass`);
    }
    assertContains(source, /profiles_read_self_or_platform[\s\S]*?has_active_staff_link/, `${sourceName} profiles self-read link guard`);
  }
});

test('API roles cannot write TeamMember profile links directly', () => {
  for (const source of [schema, adminLifecycleAndTeamMigration]) {
    assertContains(source, /REVOKE ALL ON TABLE public\."TeamMember" FROM PUBLIC, anon, authenticated, service_role/, 'TeamMember base privilege revoke');
    assertContains(source, /GRANT INSERT \([\s\S]*?\)\s+ON public\."TeamMember" TO authenticated/, 'column-limited TeamMember insert grant');
    assertContains(source, /GRANT UPDATE \([\s\S]*?\)\s+ON public\."TeamMember" TO authenticated/, 'column-limited TeamMember update grant');
    assertNotContains(source, /GRANT (?:INSERT|UPDATE) \([^;]*profile_id[^;]*\) ON public\."TeamMember" TO (?:anon|authenticated|service_role)/i, 'direct profile_id write grant');
    assertContains(source, /has_column_privilege\([\s\S]*?profile_id[\s\S]*?UPDATE/, 'effective profile_id privilege assertion');
  }
});
