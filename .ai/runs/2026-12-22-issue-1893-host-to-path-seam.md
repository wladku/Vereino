# Run log — issue #1893: host-to-path seam for a module's public pages

- **Trigger:** cezar `vereino-issue` run `8ca17ec8-14a7-4018-b1f9-c030aee7a139` (label `cezar` on #1893), skill `om-auto-fix-issue`.
- **Issue / epic:** #1893, epic #1840 (E59, D-070). Approval: the issue records the owner's approval of this generic, additive change (2026-12-21) and the story request (2026-12-22).
- **Branch:** `feat/issue-1893-host-to-path-seam-public-pages`.
- **Spec gate:** `direct` — one generic seam, approved on the issue; the consumer's design lives in the private Enterprise spec.

## Goal

A module can declare a host pattern `<slug>.<domain>` and the public path prefix it maps to, with its own slug validator. A matching host with a valid slug renders the prefixed page; an invalid slug answers 404; unmatched hosts, club hosts included, behave as today; no module declares a pattern here.

## Decisions

- **Seam in the Node page renderers, not in `proxy.ts`.** The proxy runs before bootstrap and may not import module code (and never `@vereino/enterprise`, `forbidden-packages:check`), so it cannot see a module's declaration or call its validator. `/` and the frontend catch-all already run after bootstrap; they read the declarations from DI (`clubCore.publicHostRoute.<id>`, the same pattern as `people.memberDestination.<id>` and `web_push.allowList.<type>`), and the validator may be async.
- **Only `unknown` hosts.** The seam is consulted only when `requestHost` answers `unknown` (a club domain is configured and the host is neither a club's address nor the instance's own). A one-club instance, club hosts and the instance address therefore never build an extra container and cannot change; a declaration whose domain equals the club domain is skipped.
- **Always prefix the path** (`<pathPrefix>/<slug><path>`), so a page on one slug's host can never reach another slug's pages through an absolute path.
- **Reserved prefixes** (`/api`, `/backend`, `/club`, `/p`, `/login`, `/reset`, `/start`, `/offline`, …) are refused at boot, so a pattern cannot shadow the club pages or the redirects of the catch-all.
- **Fail closed on the slug, open on the seam:** a throwing or rejecting validator answers 404; a failure to read the declarations (container build) leaves the request as it was without the seam.
- **Out of scope:** the TLS gate (`tls-ask` answers only club hosts), `/api` and the app's own pages on such a host; documented in the `club_core` README.

## Files changed

- `packages/app/src/modules/club_core/lib/public-host-routes.ts` (new, pure rules) + `lib/__tests__/public-host-routes.test.ts`
- `packages/app/src/modules/club_core/services/public-host-routes.ts` (new, `registerPublicHostRoute`, `registeredPublicHostRoutes`) + `services/__tests__/public-host-routes.test.ts`
- `packages/app/src/modules/club_core/services/request-public-host.ts` (new, reads `next/headers`)
- `packages/app/src/app/(frontend)/[...slug]/page.tsx`, `packages/app/src/app/page.tsx` (consult the seam first)
- `packages/app/src/modules/club_core/README.md`, `BACKWARD_COMPATIBILITY.md` (new extension point)

## Commands and results

- `npx jest` on both new test files with coverage: 20 tests passed, 100 % lines/branches/functions on both files.
- `yarn generate`, `yarn typecheck`: passed.
- `yarn verify`: first run failed at `lint` (`require-await`, `no-unnecessary-boolean-literal-compare`, `no-confusing-void-expression` in the new files); fixed, `yarn verify --from lint` then passed every remaining step (all 23 steps green).
- `yarn test:integration:vereino --filter TEST-M03`: 3 passed (club addresses, the neutral landing page, 404 for an unknown label, sign-in per host) — club hosts unchanged.

## Open problems / next steps

- A consumer (the Enterprise `municipality_view` module) registers a pattern; its deployment needs a certificate for `*.<domain>` outside `tls-ask`.
