---
title: "Follow-up comment on #10124: toasts are translated, the default role \"admin\" is still named"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/10124#issuecomment-7679010095"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13). #10124 is our own issue (filed 2026-11-20, open). It has one comment, a triage note placing it in the reserved CRM + UI/UX area.

- **Fixed part (translation):** `packages/ui/src/backend/utils/api.ts:21-33` registers a translator (`registerAuthNoticeTranslator`, wired in `theme/QueryProvider.tsx`). The toasts use `ui.auth.accessDenied.missingFeatures`, `.requiredRoles`, `.generic` and `ui.auth.sessionExpired` (`:183`, `:221-233`). Already in 0.10.1.
- **Still open (default role):** `api.ts:208` keeps `DEFAULT_FORBIDDEN_ROLES = ['admin']`, and `formatForbiddenAccessMessage` (`:216-234`) falls back to it whenever a refusal carries no hint. `theme/QueryProvider.tsx:53, 56` (queries) and `:62, 64` (mutations) call `notifyForbiddenAccess()` with no arguments. This holds even for a `ForbiddenError` that carries `requiredFeatures`/`requiredRoles`. So a 403 from `useQuery`/`useMutation` says "this area requires the role "admin"", even when the route required a feature. `setAuthRedirectConfig` / `QueryProvider defaultForbiddenRoles` can change the list, but not avoid naming a role.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "forbidden toast admin role", "defaultForbiddenRoles". Only #2074 (open, removing the hard-coded portal-route check, a different point) and #20 (original 401/403 handling). The follow-up belongs on #10124.

## Vereino workaround

CONTRIBUTING.md patch row `packages/app/src/components/AppProviders.tsx`: `PlatformFlashTranslator` + `packages/app/src/lib/platform-flash.ts` map the role variant to the plain "no permission" text (#483). Since 0.10.1 the app catalogues also set `ui.auth.accessDenied.*`. Once upstream stops naming a default role, remove the `REQUIRED_ROLES` mapping, and with it the whole matcher if the English fallback is gone too.

## Text to file

Comment on #10124:

> Re-checked on `main` (`f49ec5126`): the translation half is done. Thanks! The toasts now come from `ui.auth.accessDenied.*` / `ui.auth.sessionExpired` through `registerAuthNoticeTranslator`.
>
> The second half is still there. `QueryProvider`'s `QueryCache`/`MutationCache` `onError` calls `notifyForbiddenAccess()` without arguments, also for a `ForbiddenError` that carries `requiredFeatures`/`requiredRoles`. `formatForbiddenAccessMessage` then falls back to `DEFAULT_FORBIDDEN_ROLES = ['admin']` (`packages/ui/src/backend/utils/api.ts`). Any 403 from a query or mutation therefore says "this area requires the role "admin"", even when the route required a feature and the user's role is not called admin.
>
> Suggested fix:
> 1. In `QueryProvider`, pass the error's hints: `notifyForbiddenAccess({ requiredFeatures: error.requiredFeatures, requiredRoles: error.requiredRoles })`.
> 2. With no hints, use `ui.auth.accessDenied.generic` instead of inventing a role. Default `DEFAULT_FORBIDDEN_ROLES` to `[]`, and keep `setAuthRedirectConfig({ defaultForbiddenRoles })` for apps that want it.
>
> Test: a query rejecting with `new ForbiddenError(..., { requiredFeatures: ['x.view'] })` flashes the missing-feature text, and a bare `{ status: 403 }` flashes the generic text.
