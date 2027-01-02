# Project Instructions

## At the start of each task

1. Read `docs/AGENTS.md`, `docs/README.md`, and `docs/PENDENCIAS.md`.
2. Before any Git command, run only `git rev-parse --show-toplevel`. If it resolves to `/home/dilneysantos` (or another directory broader than this repository), stop all Git operations and report the unsafe root. Only after confirming the exact project root may you inspect status, branch, or commits. Never use Git to inspect or mutate a broader home directory.
3. Read the specification, plan, and backlog entries related to the task. Do not assume a checklist item is complete without current test or environment evidence.

## Architecture and security

- The product is Gestor Pro, with Bruno Lava Car as one tenant. Keep the platform login and platform console institutional; load each company's branding only inside its tenant context, with Portuguese user-facing copy.
- The frontend is React, Vite, TypeScript, TanStack Query, and Supabase Auth/PostgreSQL/Storage. The Express/Prisma backend remains legacy until the data migration and production cutover are explicitly verified.
- Every business row is scoped to `company_id`. Tenant and role authority comes from the authenticated Supabase profile and database RLS, never browser-supplied role, author, or tenant claims.
- Roles are `platform_admin`, `company_admin`, and `staff`. Staff can create and read only their own service orders; they cannot access administrative, financial, quote, note, or team-management workflows.
- `profiles.is_active` is trusted server/database state. Inactive profiles resolve neither an application role nor a tenant, including when an old Auth JWT is still valid. Platform account lifecycle changes must go through a server-verified platform-admin Edge Function.
- Optional access for an operational team member reuses `TeamMember`, Supabase Auth, and `profiles`; `TeamMember.profile_id` must reference a profile in the same company. Operational-only team rows do not create Auth users.
- Deactivating a linked team member blocks staff role/tenant resolution; deleting the member deactivates the linked staff profile in the same transaction.
- The `/admin` console is exclusively for trusted `platform_admin` profiles. Company operations use a separate layout and tenant context; selecting a company for supervision must never change the authenticated profile's role or tenant authority.
- Company lifecycle (`active`, `inactive`, `pending`, archived) is controlled by platform administration. Company users cannot change lifecycle fields, and inactive/archived companies must fail tenant resolution in database authorization helpers.
- Platform administrator directory and invitation operations must revalidate the caller's trusted profile server-side. Invitation payloads cannot choose a role or developer permission.
- Store money as integer cents in `*_cents` columns. Never put Supabase service-role credentials or other server secrets in Vite environment variables or browser code.
- Company operations use the active tenant's own `logo_storage_key`; `logo_url` is legacy-only and is never accepted from the browser as identity authority. Missing logos use a neutral placeholder and must not reuse another tenant's logo.
- Invitation emails use the versioned Supabase Auth Invite user template at `supabase/templates/invite.html`; company branding comes from trusted Auth user metadata and the template preserves `{{ .ConfirmationURL }}`. Do not claim production email copy changed until the hosted Auth template is verified.
- Password recovery uses the versioned `supabase/templates/recovery.html` template and the existing Supabase Auth `resetPasswordForEmail`/`updateUser` flow. Keep `{{ .ConfirmationURL }}`, require a valid recovery callback before showing the password form, and never claim the hosted template changed until Dashboard verification.
- Use private Storage objects and short-lived signed URLs. Persist stable object paths, not signed URLs.
- The frontend must fail visibly when required public Supabase configuration is absent; never leave an empty root or silently present a blank page.
- Preserve transactional document numbering, recalculated totals, and irreversible quote-to-order conversion.

## Development and verification

- Read `.env` files by variable name only; never print or copy secret values.
- Frontend checks run from `frontend/`: `npm test`, `npx tsc -b --pretty false`, `npm run lint`, and `npm run build`.
- For platform-console changes, also test company lifecycle/tenant access, duplicate CNPJ normalization, role-gated Edge Functions, and the separate platform and company layouts.
- Do not run backend tests against a developer or hosted database. Confirm the test database configuration before invoking backend tests.
- Do not start Docker, apply SQL remotely, deploy, or push unless the user explicitly authorizes that side effect.
- Stage only files belonging to the current task. Preserve unrelated worktree changes.
- If Git-root validation fails, do not run `status`, `diff`, branch/log queries, staging, or remote operations; continue only with safe file-level work if it can preserve existing state.

## Closeout

- Update `docs/PENDENCIAS.md` with completed work, test evidence, and remaining external setup.
- Update `docs/README.md` when architecture, setup, deployment, or project status changes.
- Keep unresolved issues explicit; do not describe an unverified external configuration as complete.
