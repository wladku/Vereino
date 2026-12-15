---
title: "Comment on #4271: e-mail links use one base URL and the origin allow-list takes exact origins only"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/4271#issuecomment-7679009699"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- `packages/shared/src/lib/url.ts`:
  - `getSecurityEmailBaseUrl` (`:263-274`) always returns `APP_URL`, after `assertAllowedAppOrigin` (`:216-242`); `toSecurityEmailUrl` (`:276-279`) builds on it;
  - the allow-list (`readAllowedOrigins`, `:64-71`) is the exact origins of `APP_URL`, `NEXT_PUBLIC_APP_URL` and `APP_ALLOWED_ORIGINS`. There is no wildcard or pattern, and no way for a module to add the hosts it serves.
- Callers that put the link in an e-mail:
  - `auth/api/reset.ts` (`toSecurityEmailUrl(req, '/reset/__token__')`);
  - `auth/commands/users.ts:652-653` (invitation, `getSecurityEmailBaseUrl()` + `/reset/<token>`);
  - `auth/api/users/resend-invite/route.ts`, `customer_accounts/api/signup.ts`, onboarding.
- Effect for an app that serves one instance on several hosts (e.g. `<org>.example.org`):
  - every reset/invitation link points at `APP_URL`;
  - a flow started on another host with that request as input is refused with `AppOriginRejectedError`, unless each host is listed one by one in `APP_ALLOWED_ORIGINS`.
- Existing issue: #4271 (open, label `enterprise`) asks for per-organization backend domains and lists "all generated absolute links (emails, invitations, password resets…)" as a goal. A maintainer comment (2026-11-12) says it is planned for Enterprise and community PRs will not be accepted. So the channel is a comment that adds the concrete code points, not a PR.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "APP_ALLOWED_ORIGINS", "wildcard origin", "invitation link APP_URL", "getSecurityEmailBaseUrl". Only #4271 covers it.

## Vereino workaround

#1329 and #1376 (lesson `platform-origin-check-knows-no-club-hosts`):
- Vereino builds its own invitation and account links on the club origin (`clubOrigin(publicSlug)`, else `getSecurityEmailBaseUrl(undefined)`);
- it checks a request's origin with `assertAllowedAppOrigin(request, originCheckEnv(process.env, clubBase))` (`foundation/lib/email-link-origin.ts`), i.e. the platform list plus that one club origin;
- the platform reset is replaced by the #1384 route override.

Once upstream has a per-host base URL and allow-list hook, move these to it and drop `email-link-origin.ts`.

## Text to file

Comment on #4271:

> One concrete part of this, from an app that serves one instance on several hosts (one subdomain per organization), in case it helps scope the work:
>
> - Every security and invitation e-mail link comes from `getSecurityEmailBaseUrl` / `toSecurityEmailUrl` (`packages/shared/src/lib/url.ts`). These always return `APP_URL`. Used by `auth/api/reset.ts`, `auth/commands/users.ts` (invitation), `auth/api/users/resend-invite`, `customer_accounts/api/signup.ts` and onboarding. A user who signs in on `acme.example.org` gets reset and invitation links to the main domain.
> - `assertAllowedAppOrigin` accepts only the exact origins in `APP_URL`, `NEXT_PUBLIC_APP_URL` and `APP_ALLOWED_ORIGINS`. With many organization hosts, each one must be listed, and a new organization needs a config change and a restart.
>
> Two small seams would let an app solve this on its side without the full backend-domain feature:
> 1. A resolver hook for the e-mail base URL, e.g. `registerSecurityEmailBaseUrlResolver((ctx) => string | null)` receiving the user's tenant/organization. It falls back to `APP_URL` when it returns null.
> 2. A hook (or a pattern such as `https://*.example.org` in `APP_ALLOWED_ORIGINS`) that lets the app accept the hosts it serves.
>
> Happy to open a PR for either seam if that fits the Enterprise plan; otherwise this is just context for #4271.
