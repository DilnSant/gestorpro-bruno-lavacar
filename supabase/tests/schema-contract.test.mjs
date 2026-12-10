import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const schema = await readFile(
  new URL('../schema_bruno_lavacar.sql', import.meta.url),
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
