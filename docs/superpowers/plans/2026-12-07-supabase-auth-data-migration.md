# Supabase Auth and Data Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace frontend-to-Express access with Supabase Auth, PostgreSQL and private Storage, preserving Bruno Lava Car workflows and enforcing tenant and role boundaries in the database.

**Architecture:** The Vite client uses the pinned Supabase JavaScript SDK with a publishable/anon key. A trusted `profiles` row linked to `auth.uid()` is the source of role and tenant; RLS protects every exposed table and Storage object. Atomic RPCs implement OS and quote invariants; Edge Functions hold the only privileged user-provisioning credential.

**Tech Stack:** React 19, Vite, TypeScript, TanStack Query, Supabase Auth, PostgreSQL/RLS, Supabase Storage, Supabase Edge Functions (Deno), Vitest, pgTAP, Vercel.

**Spec:** [2026-08-28-supabase-auth-data-migration-design.md](../specs/2026-08-28-supabase-auth-data-migration-design.md)

## Global Constraints

- Every business row remains tied to `company_id`; tenant identity comes only from the trusted profile associated with `auth.uid()`.
- Missing profile or tenant denies access; it never broadens a query.
- `platform_admin`, `company_admin`, and `staff` are separate trusted roles; never authorize with user-editable metadata or client-supplied roles.
- `staff` can read only OS created by that account and can create OS; it cannot edit/delete OS or access reports, notes, quotes, finance or team administration.
- RLS protects every exposed business table and all subordinate rows; Storage buckets are private and policy-protected.
- `service_role` and all server-side secrets stay out of browser bundles.
- Monetary values remain integer cents in `*_cents` columns; totals are recomputed by trusted database operations.
- OS creation, updates of related items, status transitions, and quote conversion preserve transactional invariants.
- The Vercel project uses `frontend/` as Root Directory, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `dist`; production frontend requests do not depend on Express `/api`.
- Preserve Bruno Lava Car — Estética Automotiva identity, existing routes and supported workflows except for the approved role restrictions.

## Review Focus

- Missing or deleted profile, or profile without a company: expect no business data access; test in Task 2 with `test_missing_profile_denies_business_access`.
- Forged `company_id`, role or creator ID: expect RLS/RPC to ignore or reject the supplied values; test in Task 2 and Task 5 with `test_client_cannot_forge_tenant_or_creator`.
- A staff account querying another staff member's OS or nested items: expect neither parent nor child rows; test in Task 2 with `test_staff_cannot_read_other_users_order_or_items`.
- A user opening an attachment from another tenant, or a stale signed URL: expect denial/expiry and no public object access; test in Task 8 with `test_private_storage_denies_cross_tenant_and_expired_links`.
- Concurrent creation/conversion and attempts to edit converted quotes: expect unique numbers, one conversion, consistent item totals and immutable converted quote; test in Task 5/6 with `test_concurrent_order_numbering_and_quote_conversion`.

---

## File and Component Map

| Area | Files | Responsibility |
|---|---|---|
| Supabase client | `frontend/src/lib/supabase.ts`, `frontend/src/lib/database.types.ts`, `frontend/src/vite-env.d.ts`, `frontend/.env.example` | Typed browser client and public environment contract |
| Database | `supabase/config.jsonc`, `supabase/migrations/`, `supabase/tests/database/` | Existing-schema baseline, profiles, helpers, RLS, RPCs and pgTAP coverage |
| Session and routes | `frontend/src/context/CompanyContext.tsx`, `frontend/src/App.tsx`, `frontend/src/pages/Login.tsx`, `frontend/src/pages/CompanySetup.tsx` | Supabase session lifecycle and role-based navigation |
| Data services | `frontend/src/lib/services/` | Typed entity queries/mutations that retain current screen contracts |
| Existing screens | `frontend/src/pages/`, `frontend/src/components/DocumentForm.tsx`, `frontend/src/components/Layout.tsx` | Replace REST calls with domain services; maintain brand and authorized UX |
| File handling | `frontend/src/lib/services/storage.ts`, `supabase/functions/upload-file/index.ts`, `supabase/migrations/`, `scripts/migrate-uploads-to-supabase.ts` | Private uploads, trusted file validation, signed URLs and verified legacy file transfer |
| Provisioning | `supabase/functions/invite-staff/index.ts`, `frontend/src/pages/TeamMembers.tsx` | Admin-authorized invitation without exposing privileged credentials |
| Verification/deploy | `DEPLOY.md`, `frontend/vercel.json`, `frontend/tests/` | Frontend-only Vercel instructions and end-to-end regression coverage |

Use the Supabase CLI to initialize the local project and create imperative migrations; let the installed CLI generate migration filenames. Use CLI `--help` before invoking commands. The current Supabase CLI defaults local commands and requires explicit confirmation for hosted changes; do not apply migrations to production as part of local testing.

### Task 1: Setting up typed Supabase client

**Files:**
- Create: `supabase/config.jsonc` (generated by `supabase init`)
- Create: `frontend/src/lib/supabase.ts`
- Create: `frontend/src/lib/database.types.ts` (generated from the local schema; regenerate after Task 2)
- Modify: `frontend/package.json`, root `package.json`, root and frontend lockfiles, `frontend/src/vite-env.d.ts`
- Create: `frontend/.env.example`
- Test: `frontend/tests/supabase-client.test.ts`

**Interfaces:**
- Produces: `supabase: SupabaseClient<Database>` exported from `src/lib/supabase.ts`; the checked-in `Database` type is regenerated after each schema migration.
- Environment variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; missing values fail with a clear startup error.

- [ ] **Step 1: Write failing client-configuration tests** named `requires_public_supabase_environment` and `creates_typed_client_from_public_environment`; assert missing values are rejected and values are passed to `createClient`.
- [ ] **Step 2: Run `cd frontend && npm test -- supabase-client.test.ts`**; confirm the tests fail because the module/configuration does not exist.
- [ ] **Step 3: Add `@supabase/supabase-js@2.120.0` as an exact frontend dependency and `supabase@3.5.0` as an exact root development dependency**; update both root and frontend lockfiles. Initialize local Supabase with the CLI, start the local stack with Docker, and implement the typed client/environment guard.
- [ ] **Step 4: Run `cd frontend && npm test -- supabase-client.test.ts && npx tsc -b`**; expect tests and type-check to pass.
- [ ] **Step 5: Commit** as `feat: add typed Supabase client`.

### Task 2: Baseline existing schema and add trusted profiles/RLS

**Files:**
- Create: CLI-generated baseline migration under `supabase/migrations/` for the current Prisma schema
- Create: CLI-generated additive migration under `supabase/migrations/` for profiles, authorship, policies, grants and indexes
- Modify: `backend/prisma/schema.prisma` to reflect nullable `ServiceOrder.created_by_id`; Supabase CLI remains the migration authority after this task
- Create: `supabase/tests/database/profiles_rls.test.sql`
- Test: local Supabase database via pgTAP

**Interfaces:**
- `public.profiles`: `id uuid primary key references auth.users(id)`, `display_name text`, `role text` constrained to `platform_admin | company_admin | staff`, `company_id text` referencing the existing company identifier.
- `private.current_app_role() returns text`, `private.current_company_id() returns text`, and `private.is_platform_admin() returns boolean`; helper functions read the `profiles` row for `(select auth.uid())`, never user metadata.
- Existing Prisma table names and IDs are preserved during rollout. `ServiceOrder.created_by_id text null` stores `auth.uid()::text`; legacy rows remain null.
- Tenant insert/update triggers assign or verify `company_id` against the trusted profile for company users; only `platform_admin` may supply an explicit target company, which is checked against an existing company. The client never chooses a tenant for `company_admin` or `staff`.

- [ ] **Step 1: Capture the current database schema as a non-destructive baseline** using the Supabase CLI's supported pull/diff flow after checking its help. Compare it with `backend/prisma/schema.prisma` and existing Prisma migrations; do not reset or replay the baseline against a data-bearing project.
- [ ] **Step 2: Add pgTAP tests** `test_anon_cannot_read_business_data`, `test_missing_profile_denies_business_access`, `test_company_admin_is_tenant_scoped`, `test_staff_cannot_read_other_users_order_or_items`, `test_staff_can_read_reference_data`, `test_legacy_user_passwords_not_exposed`, `test_roles_cannot_change_profile_privileges`, and `test_platform_admin_scope_is_explicit`. Include forged tenant and creator values.
- [ ] **Step 3: Run `supabase test db` on the local Supabase database**; verify the new policy tests fail before the additive migration.
- [ ] **Step 4: Create and apply the additive local migration** that adds the profile and creator fields; enable RLS on every table in the exposed schema, revoke `anon` and `authenticated` access to legacy `User` password hashes and legacy upload bytes, and grant only required operations. Add operation-specific policies for company admin, staff and platform admin; protect child rows by checking their authorized parent. Keep helper functions in a non-exposed schema, grant only the needed schema/function access, use least privilege, and avoid `SECURITY DEFINER` unless a reviewed privilege boundary requires it.
- [ ] **Step 5: Run local database tests and lint**; expect all role/tenant tests to pass and no exposed table to remain without RLS and explicit grants.
- [ ] **Step 6: Update the Prisma schema model for `created_by_id` without adding a second competing migration** and run `cd backend && npx prisma validate && npx tsc --noEmit`; expect the legacy Express code to remain compatible and historical author IDs to remain null.
- [ ] **Step 7: Commit** as `feat: establish Supabase schema and tenant RLS`.

### Task 3: Migrating Supabase Auth and role-gated navigation

**Files:**
- Modify: `frontend/src/context/CompanyContext.tsx`, `frontend/src/App.tsx`, `frontend/src/pages/Login.tsx`, `frontend/src/pages/CompanySetup.tsx`
- Create: `frontend/tests/CompanyContext.test.tsx`, `frontend/tests/routes.test.tsx`
- Test: existing login, screen and context tests

**Interfaces:**
- `Usuario`: `{ id: string; email: string; name: string; role: 'platform_admin' | 'company_admin' | 'staff'; company_id: string | null; company: Empresa | null }`.
- `ContextoEmpresa` preserves `user`, `isLoading`, `login(email, password)`, and `logout()`. Remove public `cadastrar` and `setupCompany`. Expose `selectedCompanyId: string | null` and `selectCompanyForPlatformAdmin(id: string): void` as UI state only; it never changes identity or authorization, and RLS grants cross-company access only to the trusted `platform_admin` profile. Do not retain a local-only impersonation claim.
- Session identity is `auth.uid()`; role/company data is loaded from `profiles` and `Company`, never `user_metadata`.

- [ ] **Step 1: Write failing tests** `restores_session_from_supabase_auth`, `clears_profile_on_sign_out`, `login_uses_supabase_auth`, `company_admin_cannot_open_platform_admin`, `staff_is_redirected_from_restricted_routes`, `unprovisioned_user_is_denied`, and `platform_admin_selection_does_not_change_role_or_tenant_claims`.
- [ ] **Step 2: Run `cd frontend && npm test -- CompanyContext.test.tsx routes.test.tsx`**; confirm the new session and role scenarios fail.
- [ ] **Step 3: Implement session subscription/loading and password login through the SDK; load the trusted profile; remove open registration and self-service company setup; add route guards that match the role matrix. Keep all existing public route paths and brand presentation.**
- [ ] **Step 4: Run the targeted tests and `cd frontend && npx tsc -b`**; expect session restoration, logout and denied-route behavior to pass.
- [ ] **Step 5: Commit** as `feat: use Supabase Auth for application sessions`.

### Task 4: Migrating clients, vehicles and catalog access

**Files:**
- Create: `frontend/src/lib/services/clients.ts`, `vehicles.ts`, `catalog.ts`
- Modify: `frontend/src/components/DocumentForm.tsx`, `frontend/src/pages/Clients.tsx`, `Vehicles.tsx`, `ServicesInventory.tsx`
- Create: `frontend/tests/services/clients.test.ts`, `vehicles.test.ts`, `catalog.test.ts`
- Test: relevant tests in `frontend/tests/telas.test.tsx`

**Interfaces:**
- `listClients(scope?: QueryScope): Promise<Client[]>`, `saveClient(id: string | null, input: ClientInput, targetCompanyId?: string | null): Promise<Client>`, `deleteClient(id: string): Promise<void>`, and `importClients(rows: ClientInput[], targetCompanyId?: string | null): Promise<{ imported: number; skipped: number }>` in `clients.ts`.
- `listVehicles(scope?: QueryScope): Promise<Vehicle[]>`, `saveVehicle(id: string | null, input: VehicleInput, targetCompanyId?: string | null): Promise<Vehicle>`, and `deleteVehicle(id: string): Promise<void>` in `vehicles.ts`.
- `listCatalogItems(activeOnly?: boolean, scope?: QueryScope): Promise<CatalogItem[]>`, `saveCatalogItem(id: string | null, input: CatalogItemInput, targetCompanyId?: string | null): Promise<CatalogItem>`, and `deleteCatalogItem(id: string): Promise<void>` in `catalog.ts`.
- Add `QueryScope = { targetCompanyId?: string | null }` in `frontend/src/lib/services/types.ts`. List/get services use it only to show the selected company to `platform_admin`; RLS remains authoritative and company users never submit a tenant override.
- Queries use the existing Prisma table/field names initially and explicitly select only the columns required by each screen. Company-user inserts omit `company_id`; the database derives it. An explicit target is passed only for platform-admin actions and is checked by RLS/database triggers. UI filters are not authorization.

- [ ] **Step 1: Add service unit tests** for list/save/delete, duplicate plate/CPF errors, CSV import partial failures, and staff read-only catalog/client/vehicle behavior.
- [ ] **Step 2: Run the targeted test files**; verify they fail before service modules exist.
- [ ] **Step 3: Implement typed Supabase services and replace all matching page and `DocumentForm` REST calls.** Preserve existing form field names and translate database errors into clear Portuguese messages.
- [ ] **Step 4: Run the service tests, relevant screen tests, `cd frontend && npx tsc -b`**; expect tests and type-check to pass.
- [ ] **Step 5: Commit** as `feat: migrate client vehicle and catalog data access`.

### Task 5: Migrating service orders and author-scoped staff access

**Files:**
- Create: `frontend/src/lib/services/serviceOrders.ts`
- Modify: `frontend/src/pages/ServiceOrders.tsx`, `ServiceOrderForm.tsx`, `frontend/src/components/DocumentForm.tsx`
- Modify: CLI-generated migration for company counters and order RPCs
- Create: `supabase/tests/database/service_orders.test.sql`, `frontend/tests/services/serviceOrders.test.ts`

**Interfaces:**
- `listServiceOrders(scope?: QueryScope): Promise<ServiceOrder[]>`, `getServiceOrder(id: string): Promise<ServiceOrder>`, `createServiceOrder(input: ServiceOrderDraft, targetCompanyId?: string | null): Promise<ServiceOrder>`, `updateServiceOrder(id: string, input: ServiceOrderDraft): Promise<ServiceOrder>`, `transitionServiceOrder(id: string, status: ServiceOrderStatus): Promise<ServiceOrder>`, and `deleteServiceOrder(id: string): Promise<void>`.
- RPCs: `public.create_service_order(p_company_id text, p_input jsonb)`, `public.update_service_order(p_id text, p_input jsonb)`, `public.transition_service_order(p_id text, p_status text)`, and `public.delete_service_order(p_id text)`. For `company_admin` and `staff`, `created_by_id` and `company_id` are derived from the trusted profile/auth context; a supplied target must be null or match that profile. A `platform_admin` may target a selected company only after the function verifies the trusted role and confirms the company exists.
- Direct writes to OS and item tables are revoked; public invoker RPC wrappers call narrowly scoped private transaction functions. Any `SECURITY DEFINER` function has a fixed `search_path`, explicit `auth.uid()`/role/tenant checks, minimal grants and pgTAP coverage.
- Item and monetary inputs use the domain’s validated `Item` shape; persisted price/totals are integer cents. RPCs return the order with ordered items in the current screen contract.

- [ ] **Step 1: Write pgTAP tests** `test_staff_creates_order_with_auth_uid`, `test_client_cannot_forge_tenant_or_creator`, `test_staff_reads_only_own_orders_and_children`, `test_staff_cannot_update_or_delete_order`, `test_direct_order_mutations_are_denied`, `test_order_totals_are_recomputed`, `test_invalid_client_vehicle_pair_is_rejected`, and `test_order_counter_increments_atomically`.
- [ ] **Step 2: Add frontend service tests** `creates_order_through_atomic_rpc`, `maps_cents_to_existing_form_contract`, `lists_only_rls_visible_orders`, `rejects_forbidden_staff_mutation`, and `concurrent_order_creates_have_unique_numbers`; run them and confirm failure.
- [ ] **Step 3: Implement counter initialization from each company's current maximum numeric order suffix and atomic number allocation; create/update/transition/delete RPCs with field validation, snapshots, status validation, item replacement and total recalculation in one transaction.** Make staff create/read-own only and company admins retain the existing order operations.
- [ ] **Step 4: Replace OS list/form REST calls with the service; disable edit, delete and status controls for staff without treating hidden controls as security.**
- [ ] **Step 5: Run `supabase test db` locally, the targeted Vitest tests, and `cd frontend && npx tsc -b`; expect concurrent numbering to remain unique and staff policies to hold for both parent and child tables.**
- [ ] **Step 6: Commit** as `feat: migrate service orders to transactional Supabase RPCs`.

### Task 6: Migrating quotes and irreversible conversion

**Files:**
- Create: `frontend/src/lib/services/quotes.ts`
- Modify: `frontend/src/pages/Quotes.tsx`, `QuoteForm.tsx`
- Modify: CLI-generated migration with quote RPCs and constraints
- Create: `supabase/tests/database/quotes.test.sql`, `frontend/tests/services/quotes.test.ts`

**Interfaces:**
- `listQuotes(scope?: QueryScope): Promise<Quote[]>`, `getQuote(id: string): Promise<Quote>`, `saveQuote(id: string | null, input: QuoteDraft, targetCompanyId?: string | null): Promise<Quote>`, `deleteQuote(id: string): Promise<void>`, and `convertQuote(id: string): Promise<ServiceOrder>`.
- RPCs: `public.create_quote(p_company_id text, p_input jsonb)`, `public.update_quote(p_id text, p_input jsonb)`, `public.delete_quote(p_id text)`, and `public.convert_quote_to_service_order(p_quote_id text)`.
- Conversion locks/claims a quote once, creates the OS and its items from immutable snapshots in the same transaction, assigns an OS number using Task 5's counter, and changes the quote to `converted`. Company administrators use their profile company; platform-admin target company is accepted only after database role validation.

- [ ] **Step 1: Write pgTAP and service tests** `test_direct_quote_mutations_are_denied`, `test_quote_conversion_is_atomic`, `test_converted_quote_is_immutable`, `test_rejected_or_empty_quote_cannot_convert`, `converts_quote_to_order_using_rpc`, `delete_converted_quote_is_rejected`, and integration test `concurrent_order_numbering_and_quote_conversion`.
- [ ] **Step 2: Run quote tests** and verify they fail against the current frontend/database.
- [ ] **Step 3: Implement quote CRUD, delete and conversion RPCs**; revoke direct quote/item mutations and use narrowly scoped transaction functions with explicit role/company checks, recalculated cent totals, quote state constraints and snapshot preservation. The new OS records the authenticated conversion actor as `created_by_id`. For `platform_admin`, validate any selected company target in the database; for all other roles derive it from `profiles`. Do not allow direct client writes to bypass converted-state checks.
- [ ] **Step 4: Replace quote screen/form REST calls** and preserve existing confirmation, print and WhatsApp behavior.
- [ ] **Step 5: Run quote pgTAP/service/screen tests and `cd frontend && npx tsc -b`**; expect a repeated or concurrent conversion to create exactly one linked OS.
- [ ] **Step 6: Commit** as `feat: migrate quotes and atomic conversion`.

### Task 7: Migrating company administration, team, notes and reports

**Files:**
- Create: `frontend/src/lib/services/company.ts`, `team.ts`, `notes.ts`, `reports.ts`, `admin.ts`
- Modify: `frontend/src/pages/AdminPanel.tsx`, `Dashboard.tsx`, `CompanySettings.tsx`, `TeamMembers.tsx`, `Notes.tsx`, `Commissions.tsx`, `MonthlyClosing.tsx`, `Financial.tsx`, `frontend/src/components/Layout.tsx`
- Modify: `supabase/functions/invite-staff/index.ts` and `TeamMembers.tsx` for authenticated invitations
- Create: `frontend/tests/services/{company,team,notes,reports,admin}.test.ts`, `supabase/tests/database/reports_notes_admin.test.sql`, `supabase/functions/invite-staff/index_test.ts`

**Interfaces:**
- Services export typed list/read/save operations for company settings, team members, notes, dashboard, commissions, monthly closing and financial reports. Company-scoped list/report calls accept `QueryScope`; `admin.ts` exposes company list to `platform_admin` and sets `selectedCompanyId` through `CompanyContext`. The selected ID filters the displayed company but does not confer access; RLS grants global access only to the trusted platform role.
- `invite-staff` accepts `{ email: string; name: string }`, validates the caller as `company_admin` through trusted server-side profile lookup, invites through Supabase Auth Admin, and creates a `staff` profile for the caller’s company. It never trusts a role or company ID in request JSON.
- Platform-wide reports/aggregations use `security_invoker` views or reviewed invoker RPCs; no view may bypass RLS by default.

- [ ] **Step 1: Add service tests** for company CRUD scoping, team administration role checks, note relation scoping, aggregate report isolation and platform-admin-only company selection; add Edge Function tests for unauthorized invitation and forged tenant/role values.
- [ ] **Step 2: Run targeted tests** and confirm they fail before the services/handlers are implemented.
- [ ] **Step 3: Implement scoped data services and SQL policies/functions**; explicitly test UPDATE `USING` and `WITH CHECK`, report views with `security_invoker`, and minimum function execution grants.
- [ ] **Step 4: Implement `invite-staff`** with the server-only secret, auth check and safe profile insertion; wire the existing team management UI to invite access separately from the non-login `TeamMember` record.
- [ ] **Step 5: Replace all remaining `/api` page calls** in the listed files; pass `selectedCompanyId` as `QueryScope` to company-scoped screens for platform-admin selection, ensure the staff navigation exposes only a non-financial dashboard of its own OS, reference data and OS creation/listing, and maintain the Bruno Lava Car design.
- [ ] **Step 6: Run `supabase test db`, `deno test supabase/functions/invite-staff/`, the service/screen tests, and `cd frontend && npm run lint && npx tsc -b`**; expect no unauthorized report, note or admin operations to succeed.
- [ ] **Step 7: Commit** as `feat: migrate company administration and reports`.

### Task 8: Moving uploads to private Supabase Storage

**Files:**
- Create: `frontend/src/lib/services/storage.ts`, `supabase/functions/upload-file/index.ts`
- Modify: `frontend/src/pages/CompanySettings.tsx`, `frontend/src/pages/Notes.tsx`
- Modify: CLI-generated migration to create/configure private bucket and object policies
- Create: `scripts/migrate-uploads-to-supabase.ts`, `frontend/tests/services/storage.test.ts`, `supabase/tests/database/storage.test.sql`, `supabase/functions/upload-file/index_test.ts`
- Modify: `frontend/tests/arquivos.test.tsx`

**Interfaces:**
- `uploadFiles(files: FileList | File[], resource: { type: 'company_logo'; companyId?: string } | { type: 'note'; noteId: string }): Promise<StoredFile[]>`, `createSignedFileUrl(path: string): Promise<string>`, and `removeStoredFile(path: string): Promise<void>`.
- Persist stable object paths, never signed URLs. The storage object key is namespaced by company and resource; RLS also checks the related authorized record.
- The private bucket retains the existing accepted MIME/type and 10 MB per-file constraints; validate content as well as file name/type before upload.

- [ ] **Step 1: Write tests** `test_private_storage_denies_cross_tenant_and_expired_links`, `rejects_disallowed_file_content`, `upload_file_rejects_mismatched_magic_bytes`, `persists_storage_path_not_signed_url`, `refreshes_signed_url_for_logo_and_note`, and `upload_failure_is_reported`.
- [ ] **Step 2: Run storage and file UI tests**; confirm the existing Express upload contract fails for the new service tests.
- [ ] **Step 3: Implement private bucket/policies and `upload-file` Edge Function**; authenticate the caller, derive company/resource access from the trusted profile and related row, validate file magic bytes and size server-side, then store using the caller-scoped Storage client so RLS remains authoritative. Use a typed resource argument (`company_logo` or `note` with its note ID), create a note before uploading its attachments, and persist the returned stable storage paths only after validation. Implement the frontend service for upload/read/delete and signed-URL creation. If upsert is used, grant and test its required SELECT/INSERT/UPDATE path.
- [ ] **Step 4: Implement a resumable legacy transfer script** that reads Upload bytes, verifies SHA-256, preserves metadata, writes stable object keys and emits counts/errors without PII or secrets. Re-running must be idempotent.
- [ ] **Step 5: Switch company logo and note attachments** to stable paths and fresh signed URLs; remove references to `/api/upload`, `/api/files`, and the Express URL helper.
- [ ] **Step 6: Run `supabase test db`, `deno test supabase/functions/upload-file/`, and frontend file tests**; verify cross-tenant access fails and attachment/logo paths survive reloads without persisting signed URLs.
- [ ] **Step 7: Commit** as `feat: migrate attachments to private Supabase Storage`.

### Task 9: Provisioning and migrating existing accounts/data

**Files:**
- Create: `docs/runbooks/supabase-provisioning-and-migration.md`
- Create: `scripts/migrate-users-to-supabase-auth.ts`, `scripts/migration-mapping.ts`
- Create: `frontend/tests/migration-mapping.test.ts`
- Modify: `supabase/functions/invite-staff/index.ts` if integration tests reveal provisioning gaps
- Test: provisioning script tests and migration dry-run report

**Interfaces:**
- Provisioning runbook covers account creation/invitation, verified identity-to-profile mapping, assigning `platform_admin` from an authorized administrative procedure, forced initial password reset, and no credentials in source control.
- Data mapping report covers existing company/user IDs, profile role assignment, OS creator backfill (historical unknown remains `null`), table counts, foreign-key integrity, upload checksums and rejected rows.
- Never assume existing Argon2 hashes can be imported into Supabase Auth; existing users receive the configured reset/invitation flow unless compatibility has been proven explicitly.

- [ ] **Step 1: Write `frontend/tests/migration-mapping.test.ts`** for case-normalized email matching, ambiguous or unmatched account rejection, role mapping only after verified identity matching (only the already approved platform-admin identity → `platform_admin`; verified owner → `company_admin`; explicitly provisioned employee → `staff`), preserved company IDs, null historical authorship and duplicate-run idempotency. Put pure mapping functions in `scripts/migration-mapping.ts`.
- [ ] **Step 2: Run `cd frontend && npm test -- migration-mapping.test.ts`** and verify ambiguous identities stop the migration rather than being auto-associated.
- [ ] **Step 3: Implement the runbook and an idempotent migration script** that accepts secrets from environment/secret storage, supports dry-run, uses batches, and reports counts without personal data.
- [ ] **Step 4: Validate against a sanitized database copy and backup restore**; compare per-table counts, foreign keys, profile mappings and attachment checksums. Do not execute against production in this task.
- [ ] **Step 5: Commit** as `docs: document Supabase account and data migration`.

### Task 10: Removing frontend Express dependency and preparing Vercel cutover

**Files:**
- Modify: `DEPLOY.md`, `frontend/vercel.json`, `frontend/package.json` only if frontend-root commands need correction
- Modify: frontend source/tests only for remaining Express coupling found by search
- Create: `frontend/tests/no-express-api.test.ts`
- Test: Vercel frontend-root build and full test suites

**Interfaces:**
- Browser production configuration requires only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; no `VITE_API_URL`, Express JWT, `DATABASE_URL`, or service key.
- No production browser code calls `/api`, localhost, `fetch` to Express or an external backend.
- Express remains available as a controlled rollback only; rollback must disable staff access if the legacy Express authorization cannot enforce authorship restrictions.

- [ ] **Step 1: Add a regression test** `frontend_has_no_express_api_or_localhost_calls` scanning `frontend/src` for `/api`, `localhost:3000`, `VITE_API_URL` and raw backend `fetch` usage, allowing only the Supabase SDK and non-API browser file rendering.
- [ ] **Step 2: Run the scan test and `cd frontend && npm test`**; record any remaining Express-dependent screens and migrate them before proceeding.
- [ ] **Step 3: Update deployment documentation** for Root Directory `frontend/`, required Vite variables, private Storage, Auth email/redirect settings, Preview testing, backup, production migration, monitoring and secure rollback. Keep the brand and existing SPA output configuration.
- [ ] **Step 4: Run the frontend-root commands** `cd frontend && npm run lint && npm test && npx tsc -b && npm run build`; expect all to pass and `frontend/dist/index.html` to exist.
- [ ] **Step 5: Run a Vercel Preview smoke test** using only public Supabase config; verify login, profile load, customer/vehicle read, staff OS create/read, admin quote conversion and private file rendering with test accounts.
- [ ] **Step 6: Commit** as `docs: prepare frontend-only Supabase deployment`.

### Task 11: Applying controlled cutover and final security verification

**Files:**
- Modify: `docs/runbooks/supabase-provisioning-and-migration.md`, `DEPLOY.md` with verified cutover/rollback details
- Test: full local Supabase pgTAP, Edge Function tests, frontend suite and Vercel Preview
- Operational: Supabase Dashboard/CLI and Vercel settings; never store resulting credentials in the repository

**Interfaces:**
- Cutover begins only after a verified database backup, complete migration report, passing RLS matrix and successful Preview smoke test.
- Rollback must not re-open cross-tenant access or let staff read all company OS through Express.

- [ ] **Step 1: Run local database tests, `supabase db lint`, available Supabase database security advisors (check the installed CLI help; use the supported MCP advisor if the CLI has no advisor command), Edge Function tests, and full frontend checks**; require all to pass before touching hosted data.
- [ ] **Step 2: Restore the backup to a staging project and execute the migration there**; compare record counts, referential integrity, profile mappings and Storage checksums.
- [ ] **Step 3: Run the authorization matrix in staging** with anonymous, company admin, two staff identities and platform admin; test forged tenant/creator fields, nested relations, converted quotes and expired/cross-tenant Storage URLs.
- [ ] **Step 4: Apply the reviewed migration to production only after the owner has the verified backup and accepts the deployment window; provision/reset accounts securely and migrate files.**
- [ ] **Step 5: Deploy Vercel Preview/Production and verify browser network traffic contains no Express origin or `/api` requests; monitor Auth, Postgres and Storage errors.**
- [ ] **Step 6: Keep Express rollback gated; disable staff login there before any rollback that could expose other staff OS. Decommission Express only after the agreed observation window and verified backup retention.**
- [ ] **Step 7: Commit** as `docs: record verified Supabase production cutover`.

## Self-Review

- **Spec coverage:** Auth/provisioning (Tasks 3, 7, 9); trusted roles and RLS (Task 2); tenant-scoped reference data (Task 4); authored OS and atomic totals/status changes (Task 5); quote immutability/conversion (Task 6); company administration, reports, team and notes (Task 7); private Storage and migration (Task 8); Vercel and no-Express frontend (Task 10); backup, test matrix, cutover and safe rollback (Task 11).
- **Step scan:** Each task has failing-test, implementation, targeted verification and commit/cutover results; migration filenames are generated by the installed Supabase CLI rather than guessed.
- **Type consistency:** The typed client produces `Database`; generated database types feed typed service modules; `Usuario` is defined once in Task 3 and used by role-aware pages; cents and `created_by_id` remain consistent between SQL, Prisma tracking and frontend domain mappings.
- **Review focus:** All five high-risk cases in the header point to explicit tests in their owning tasks.
- **Proportion:** The plan is split into independently testable deliverables because Auth/RLS, OS/quotes, Storage and production cutover have distinct review gates but all are required for an end-to-end frontend-only migration.
