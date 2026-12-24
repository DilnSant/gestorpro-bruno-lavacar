# Project Instructions

## At the start of each task

1. Read `docs/AGENTS.md`, `docs/README.md`, and `docs/PENDENCIAS.md`.
2. Check `git status`, the current branch, and recent commits before editing.
3. Read the specification, plan, and backlog entries related to the task. Do not assume a checklist item is complete without current test or environment evidence.

## Architecture and security

- The product is Bruno Lava Car — Estética Automotiva. Keep its branding and Portuguese user-facing copy.
- The frontend is React, Vite, TypeScript, TanStack Query, and Supabase Auth/PostgreSQL/Storage. The Express/Prisma backend remains legacy until the data migration and production cutover are explicitly verified.
- Every business row is scoped to `company_id`. Tenant and role authority comes from the authenticated Supabase profile and database RLS, never browser-supplied role, author, or tenant claims.
- Roles are `platform_admin`, `company_admin`, and `staff`. Staff can create and read only their own service orders; they cannot access administrative, financial, quote, note, or team-management workflows.
- The `/admin` console is exclusively for trusted `platform_admin` profiles. Company operations use a separate layout and tenant context; selecting a company for supervision must never change the authenticated profile's role or tenant authority.
- Company lifecycle (`active`, `inactive`, `pending`, archived) is controlled by platform administration. Company users cannot change lifecycle fields, and inactive/archived companies must fail tenant resolution in database authorization helpers.
- Platform administrator directory and invitation operations must revalidate the caller's trusted profile server-side. Invitation payloads cannot choose a role or developer permission.
- Store money as integer cents in `*_cents` columns. Never put Supabase service-role credentials or other server secrets in Vite environment variables or browser code.
- Company operations use the active tenant's own `logo_storage_key`/`logo_url`; the company sidebar must use the bundled Lavacar brand asset only as a missing/broken-image fallback and must not reuse another tenant's logo.
- Invitation emails use the versioned Supabase Auth Invite user template at `supabase/templates/invite.html`; preserve the one-time `RedirectTo` + `TokenHash` acceptance flow. Do not claim production email copy changed until the hosted Auth template is verified.
- Use private Storage objects and short-lived signed URLs. Persist stable object paths, not signed URLs.
- Preserve transactional document numbering, recalculated totals, and irreversible quote-to-order conversion.

## Development and verification

- Read `.env` files by variable name only; never print or copy secret values.
- Frontend checks run from `frontend/`: `npm test`, `npx tsc -b --pretty false`, `npm run lint`, and `npm run build`.
- For platform-console changes, also test company lifecycle/tenant access, duplicate CNPJ normalization, role-gated Edge Functions, and the separate platform and company layouts.
- Do not run backend tests against a developer or hosted database. Confirm the test database configuration before invoking backend tests.
- Do not start Docker, apply SQL remotely, deploy, or push unless the user explicitly authorizes that side effect.
- Stage only files belonging to the current task. Preserve unrelated worktree changes.

## Closeout

- Update `docs/PENDENCIAS.md` with completed work, test evidence, and remaining external setup.
- Update `docs/README.md` when architecture, setup, deployment, or project status changes.
- Keep unresolved issues explicit; do not describe an unverified external configuration as complete.
