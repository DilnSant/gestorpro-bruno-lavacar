# Supabase Password Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let existing GestorPro users request a password reset and securely set a new password through Supabase Auth.

**Architecture:** Add public request and callback pages outside the protected application routes. The request page calls Supabase Auth `resetPasswordForEmail` with an origin-specific callback; the callback waits for a valid session, calls `updateUser`, then locally signs out and returns to login with success feedback. No server secret or role changes are involved.

**Tech Stack:** React, React Router, TypeScript, `@supabase/supabase-js`, Vitest, Testing Library, Vite.

**Spec:** [2026-12-21-supabase-password-recovery-design.md](../specs/2026-12-21-supabase-password-recovery-design.md)

## Global Constraints

- Keep the recovery routes public and require an active Supabase session before updating a password.
- Use exact callbacks for production `https://gestorpro-green.vercel.app` and local `localhost:5173` and `127.0.0.1:5173`.
- Keep the response neutral so it does not reveal whether the e-mail belongs to a user.
- Never place a service-role key or admin password update endpoint in browser code.
- Never log or retain e-mail tokens, access tokens, passwords, or full callback URLs.
- Do not change the user's `platform_admin` role, company profile, or business data.
- Do not configure SMTP, add dependencies, or change billing.

## Review Focus

- Unknown e-mail: show the same neutral confirmation as for a known e-mail; pin this in the request-page test.
- Request failure or rejected redirect: show a clear error and allow another attempt; pin this in the request-page test.
- Expired/malformed recovery callback: never show the password form or call `updateUser`; pin this in the callback test.
- Weak or mismatched password confirmation: do not call Auth; pin this in the callback test.
- Valid recovery session: update once, locally sign out, remove token material from the URL, and show login success; pin this in the callback test.

## File Map

- `frontend/src/pages/Login.tsx`: link to the request page and render success feedback after reset.
- `frontend/src/pages/RequestPasswordReset.tsx`: e-mail form, neutral response, request errors.
- `frontend/src/pages/ResetPassword.tsx`: valid-session gate, password form, update and safe exit.
- `frontend/src/App.tsx`: public `/recuperar-senha` and `/redefinir-senha` routes.
- `frontend/tests/password-recovery.test.tsx`: focused flow tests with mocked Auth calls.
- `supabase/config.jsonc`: exact local recovery callback redirects.
- `docs/README.md`, `docs/PENDENCIAS.md`: behavior, production allowlist and verification state.

### Task 1: Request a reset link

**Files:**
- Modify: `frontend/src/pages/Login.tsx`
- Create: `frontend/src/pages/RequestPasswordReset.tsx`
- Create: `frontend/tests/password-recovery.test.tsx`

**Interfaces:**
- Produces `RequestPasswordReset`, which reads and validates an e-mail and invokes `supabase.auth.resetPasswordForEmail(email, { redirectTo })`.
- `redirectTo` is `${window.location.origin}/redefinir-senha`.
- The request success text is identical for all e-mail addresses.

- [x] **Step 1: Write the failing tests** for a visible login recovery link, the exact callback URL, neutral success feedback, and a retryable request error.
- [x] **Step 2: Run the focused tests and confirm they fail** because the link and request page do not exist.
- [x] **Step 3: Implement the request page and login link** with accessible labels, loading state, neutral success, and Portuguese errors.
- [x] **Step 4: Run `npm test -- --run tests/password-recovery.test.tsx tests/telas.test.tsx`** and confirm all focused tests pass.
- [x] **Step 5: Commit** as `feat: request Supabase password recovery`.

### Task 2: Accept the recovery callback and set a password

**Files:**
- Create: `frontend/src/pages/ResetPassword.tsx`
- Modify: `frontend/tests/password-recovery.test.tsx`

**Interfaces:**
- Consumes the session delivered by the Supabase redirect and requires a non-null authenticated session before showing the form.
- Calls `supabase.auth.updateUser({ password })` only after password length and confirmation checks pass.
- Calls `supabase.auth.signOut({ scope: 'local' })` after a successful update, then navigates to `/login` with transient success state.

- [ ] **Step 1: Add failing tests** for no-session/expired callback, password under eight characters, mismatched confirmation, successful update, local sign-out, and success navigation.
- [ ] **Step 2: Run the focused test and confirm the reset page is missing** and the specified cases fail.
- [ ] **Step 3: Implement the callback page**; clear query/hash token material only after session detection, and never update a password on load.
- [ ] **Step 4: Run `npm test -- --run tests/password-recovery.test.tsx`** and confirm all callback cases pass.
- [ ] **Step 5: Commit** as `feat: set password from Supabase recovery link`.

### Task 3: Wire public routes and exact local redirects

**Files:**
- Modify: `frontend/src/App.tsx`
- Modify: `supabase/config.jsonc`
- Modify: `frontend/tests/password-recovery.test.tsx`

**Interfaces:**
- Both recovery routes are public and appear alongside `/login` and `/aceitar-convite`, before protected application routes.
- Local redirects include only `http://localhost:5173/redefinir-senha` and `http://127.0.0.1:5173/redefinir-senha`.

- [ ] **Step 1: Add a failing route test** that renders both recovery routes without the authenticated application shell.
- [ ] **Step 2: Run the route test and confirm it fails** because both routes are currently missing.
- [ ] **Step 3: Add the two public routes and exact local Auth callbacks** without broad wildcard redirects.
- [ ] **Step 4: Run `npm test -- --run tests/password-recovery.test.tsx tests/routes.test.tsx`** and confirm both route and recovery tests pass.
- [ ] **Step 5: Commit** as `feat: wire public password recovery routes`.

### Task 4: Document and verify deployment requirements

**Files:**
- Modify: `docs/README.md`
- Modify: `docs/PENDENCIAS.md`

- [ ] **Step 1: Document** the user flow and the exact hosted Supabase callback `https://gestorpro-green.vercel.app/redefinir-senha`.
- [ ] **Step 2: Record** that production Auth Redirect URL allowlisting and real e-mail/password-reset smoke test require dashboard access.
- [ ] **Step 3: Run frontend tests, TypeScript, lint and build** using the commands in `docs/AGENTS.md`.
- [ ] **Step 4: Verify the production callback path returns the Vercel SPA** after deployment and do not claim email reset works until a real link is exercised.
- [ ] **Step 5: Commit** as `docs: document Supabase password recovery rollout`.

## Self-review

- Spec coverage: request link, generic response, recovery session, password validation/update, local and production callbacks, privacy, documentation, and hosted verification each have an owning task.
- Type consistency: page components are default exports; Supabase calls use `resetPasswordForEmail`, `updateUser`, and local `signOut` from the existing typed client.
- Main risk retained explicitly: production redirect allowlisting and email delivery are external and must be verified before completion.
