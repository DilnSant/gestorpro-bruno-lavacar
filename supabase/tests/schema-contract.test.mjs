import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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
