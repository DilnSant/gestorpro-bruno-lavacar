# Supabase staff invitation acceptance — design

Status: implementation in progress; local code and Auth redirect settings are
implemented. The hosted Invite user email template and end-to-end production
smoke test remain blocked on SMTP/template availability.

## Goal

Make staff invitations sent from the Bruno Lava Car app arrive at a reachable
application page in local development and production, let the invited person
accept the invitation and set an initial password, and prevent email-security
scanners from consuming the one-time token before the person opens it.

The production frontend URL supplied by the user is
`https://gestorpro-green.vercel.app`. The local Vite development server uses
port `5173` (on `127.0.0.1`; `localhost` should also be supported).

## Verified current state

- The hosted Supabase project `gestorpro-bruno-lava-car` has Auth `site_url`
  set to `http://localhost:3000`; its additional redirect URL list is empty.
- The checked-in local `supabase/config.jsonc` sets `site_url` to
  `http://127.0.0.1:3000` and only lists `https://127.0.0.1:3000` as an
  additional redirect. These addresses do not match the Vite app.
- `supabase/functions/invite-staff/index.ts` calls
  `inviteUserByEmail(email, { data })` without `redirectTo`, so Auth uses its
  Site URL fallback.
- `frontend/src/lib/supabase.ts` creates the browser client without a custom
  invite callback. `frontend/src/App.tsx` has no invitation acceptance route;
  there is no UI for setting the invited user's initial password or for
  explaining an invalid/expired invitation.
- The reported callback contains `error_code=otp_expired`. Supabase rejected
  the one-time token; a redirect mismatch alone cannot explain that code.
  Auth logs searched for this code over the prior 24 hours returned no matching
  event, so the exact cause of this individual token failure is unknown.
- Supabase documents that invite links expire according to Email OTP Expiration
  (one hour by default) and that email link scanners can consume the default
  `ConfirmationURL` before a person clicks it. The live email template was not
  inspected during diagnosis.
- A read-only CLI config diff found unrelated production differences in email
  confirmations, MFA, email rate/OTP length, database pooler, and Storage
  settings. The whole local config must not be pushed to production as part of
  this change.

## Proposed flow

1. Configure the local Supabase Auth Site URL for the Vite origin and allow the
   local `localhost` and `127.0.0.1` origins on port `5173`.
2. Configure hosted Auth with the stable production Site URL
   `https://gestorpro-green.vercel.app` and exact allowed invitation callback
   URLs for production and local development. Do not add broad Vercel wildcard
   redirects unless Preview deployments become an explicit requirement.
3. Have `invite-staff` derive the app origin from the browser's `Origin` header,
   validate it against an explicit origin allowlist, and build the fixed
   `/aceitar-convite` callback before passing it to `inviteUserByEmail`. The
   function must not accept arbitrary redirect destinations from the body.
4. Add a public `/aceitar-convite` route. The invite email template links to
   that app route with the invitation `TokenHash` and type `invite`, instead
   of linking directly to Supabase's token-consuming `ConfirmationURL`.
5. The acceptance page must not verify the token during page load. It first
   renders an explicit “Aceitar convite” action; only that user action calls
   `supabase.auth.verifyOtp({ token_hash, type: 'invite' })`. On success, show
   an initial-password form, call `supabase.auth.updateUser`, clear the token
   from the address bar, end the local invite session, and send the person to
   login with the invited user's email from the verified Auth user/session.
   Disable browser autofill for that transition so the administrator's saved
   email is not inserted into the invited user's login form.
6. Show distinct, Portuguese error states for an expired/used token, a malformed
   link, and a verification/network failure. An expired or used token must tell
   the person to request a new invitation from their administrator; do not
   silently retry verification or claim that changing the destination fixes it.
7. Keep the current token lifetime unless a separate security/product decision
   changes it. A valid resend creates a new invitation; the old link must be
   treated as invalid after use or expiry.

## Security and privacy

- The invitation remains an admin-only server action. The browser never receives
  the Supabase secret key, and role/company fields continue to come from the
  trusted caller profile inside the Edge Function.
- The Edge Function validates redirect origin and path against the app's
  configured local/production origins. The Supabase Auth redirect allowlist is
  an additional control, not a substitute for server-side validation.
- The email scanner may load the acceptance page, but page load must not call
  `verifyOtp`, update the password, or otherwise consume the invitation.
- Never log `TokenHash`, tokens, passwords, or full invitation URLs. Remove
  token material from browser history after it is exchanged or rejected.
- Change only the Auth Site URL/redirect allowlist and invite template in the
  hosted project. Do not push unrelated `config.jsonc` differences.
- The hosted project is on Supabase Free without custom SMTP; the dashboard
  currently prevents editing the Invite user template. Do not upgrade the plan
  or configure an email provider without its credentials and explicit billing
  approval. Apply the versioned TokenHash template when SMTP/template access is
  available.

## Scope

Expected implementation areas:

- `supabase/config.jsonc` for local Auth URLs;
- `supabase/functions/invite-staff/handler.ts` and `index.ts` for origin
  validation and explicit `redirectTo`;
- `supabase/functions/invite-staff/` for redirect validation and explicit
  `redirectTo`;
- `frontend/src/App.tsx` and a new acceptance page for token verification,
  initial password, and error states;
- a versioned invite email template and deployment instructions for hosted Auth;
- focused frontend and Edge Function tests, plus documented hosted verification.

Out of scope: changing sign-up, password-reset, MFA, email confirmation, or
general Auth token-lifetime behavior; changing user roles or the existing
company profile provisioning transaction; pushing all local Supabase config.

## Acceptance criteria

- A production invite targets `https://gestorpro-green.vercel.app/aceitar-convite`.
- A local invite targets the configured local Vite origin on port `5173`.
- A request containing an unapproved redirect is rejected before Auth sends an
  invitation; no redirect is silently substituted by application code.
- Loading an invitation URL without clicking its acceptance action does not
  consume the token.
- A valid invitation can be accepted once and the invited user can set an
  initial password and reach login with the invited user's e-mail prefilled.
- Expired, already-used, malformed, and network-failed links show safe,
  actionable Portuguese messages without exposing token material.
- Automated tests cover the above behavior and existing invitation authorization
  tests remain green.
- Hosted Auth settings/template are checked narrowly after update; no unrelated
  production Auth, database, or Storage setting changes.

## Deployment notes

The stable production origin is now known. Before any hosted setting change,
preview the exact Auth Site URL and redirect allowlist diff. Update only those
Auth fields and the invite email template; do not run `supabase config push`
against the current broad config diff. Deploy the Edge Function after the code
is ready, and verify the flow with a newly created test invite rather than
reusing the expired link.
