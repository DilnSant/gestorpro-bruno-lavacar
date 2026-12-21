# Supabase password recovery — design

Status: design approved in chat; implementation not started.

## Goal

Let an existing GestorPro user, including the `platform_admin`, securely
request a password reset and choose a new password from the email link. The
existing login page currently has no recovery link or recovery callback page.

## Proposed flow

1. Add an **Esqueci minha senha** link to `/login` and a public
   `/recuperar-senha` page that accepts the account email.
2. Submit the request with `supabase.auth.resetPasswordForEmail(email, {
   redirectTo: '<current app origin>/redefinir-senha'
   })`. Always show the same success message whether or not the email belongs
   to an account, to avoid revealing registered users.
3. Add a public `/redefinir-senha` callback page. It waits for a valid Supabase
   recovery session, presents new-password and confirmation fields, validates
   a minimum length of eight characters, and calls
   `supabase.auth.updateUser({ password })`.
4. Clear callback token material from the visible URL/history after Supabase
   has established the recovery session. Show Portuguese messages for expired,
   malformed, network-failed, and successfully used links. Do not auto-update a
   password on page load.
5. After success, sign out the recovery session and return the user to `/login`
   with a success notice.

## Redirect configuration

The hosted Supabase Auth Redirect URLs must allow these exact callbacks:

- `https://gestorpro-green.vercel.app/redefinir-senha`
- `http://localhost:5173/redefinir-senha`
- `http://127.0.0.1:5173/redefinir-senha`

The local Supabase configuration should include the two Vite development
callbacks. Do not add broad wildcard redirects. The app may send recovery
requests before the hosted allowlist is updated, but Supabase will reject or
redirect the callback incorrectly until the hosted configuration is completed.

## Security and privacy

- Keep recovery public, with no profile or role assumptions before the email
  token creates a valid recovery session.
- Do not disclose whether an email exists.
- Never put a service-role key or admin password update endpoint in browser code.
- Never log email tokens, access tokens, passwords, or full callback URLs.
- Do not modify the user role, company profile, or business data during reset.
- Do not manually edit `auth.users` or change password hashes in SQL.

## Scope

Expected implementation areas are the login page, two recovery pages, public
routes in `App.tsx`, focused Vitest coverage, local Supabase Auth redirects,
and project docs. Hosted Auth Redirect URLs are a separate configuration item
to verify in the dashboard. Email delivery uses Supabase Auth; do not add an
SMTP provider or billing without credentials and explicit approval.

## Acceptance criteria

- `/login` offers a working, accessible password-recovery link.
- A request sends a recovery email with a production or local callback matching
  the current app origin.
- The recovery callback only presents the update form after a valid recovery
  session is available; expired and malformed links do not change credentials.
- A valid link updates the password, clears token data from the URL, and returns
  the user to login with a success message.
- Responses do not reveal whether the email is registered.
- Tests cover request success/error, recovery callback readiness, password
  validation, update success, and invalid/expired callbacks.
- Hosted redirects are verified before calling the production flow complete.

## Current constraints

- The project URL and public Auth endpoint were recently verified reachable.
- No working forgot-password or callback route exists in the frontend today.
- The hosted Supabase Dashboard session is not connected in this workspace, so
  the production Redirect URL allowlist cannot be verified or edited here yet.
- Supabase's default email sender is best-effort and rate-limited; production
  email delivery may need SMTP configuration if recovery messages do not arrive.
