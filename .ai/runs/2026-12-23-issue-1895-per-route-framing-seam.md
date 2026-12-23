# Run log — issue #1895: per-route framing seam with an origin allow-list

- **Trigger:** cezar `vereino-issue` run `a71c79f2-19cd-49bd-aff3-d34a37a831fc` (label `cezar` on #1895), skill `om-auto-fix-issue`.
- **Issue / epic:** #1895, epic #1840 (E59, D-070). Approval: the issue records the owner's approval of this generic, additive change (2026-12-21) and the story request (2026-12-22).
- **Branch:** `feat/issue-1895-per-route-framing-seam`.
- **Spec gate:** `direct` — one generic seam, approved on the issue; the consumer's design lives in the private Enterprise spec.

## Goal

A public page route can declare itself embeddable with an origin allow-list its module resolves per request. On that route `frame-ancestors` lists exactly those origins and `X-Frame-Options` is omitted; an empty list keeps `SAMEORIGIN`; every other route keeps its headers.

## Decisions

- **Reserved namespace `/embed`.** Next.js applies `next.config.ts` headers before the proxy, and the proxy can override a config header but never remove it (`resolve-routes.js`: middleware headers are merged into the response only when non-empty). So the config must leave `X-Frame-Options` off every path the seam may open, statically, at build time, while declarations are known only at run time (and may come from the Enterprise overlay). A fixed namespace solves both: the config sends `SAMEORIGIN` on every path but `/embed/**` (`/:path((?!embed(?:/|$)).*)`, checked with Next's own `getPathMatch`), and the proxy decides there. Defence in depth: no declaration, however wrong, can open a route outside `/embed`.
- **The proxy sends `SAMEORIGIN` on every page it answers** (same value as the config outside `/embed`), so a path the config and the proxy read differently (an encoded `/embed`) still gets it.
- **Bridge through a global slot, installed from `club_core`'s `di.ts`.** The proxy is a separate bundle that runs before bootstrap (#1893 made the same call for host routes) and cannot read DI. In Next 16 the proxy runs on Node in the server process, so a resolver function in a `globalThis` slot (`@vereino/core` `installFrameAncestorsResolver`) reaches it. Not installed from `src/instrumentation.ts`: that entry is bundled in its own layer, and building request containers there would load a second copy of the module registry and its entities. `club_core`'s `register` runs with every request container the app builds; both deployments gate on `GET /api/healthz`, which builds one, before taking traffic. Before that, `/embed` keeps `SAMEORIGIN` (fail closed).
- **Fail closed everywhere:** an empty list, any invalid entry (the whole list is refused, never trimmed), more than 32 entries, a throw, a rejection, no answer within 2 s, no resolver, no covering declaration → `SAMEORIGIN`.
- **Strict origins:** exactly `https://host[:port]` (`http:` only for loopback hosts), as written; the URL parser keeps `*` and `;` in a host, so the hostname is checked against DNS labels / IP literals as well (CSP header injection).
- **`frame-ancestors` keeps `'self'`** (the platform's `createContentSecurityPolicy` always adds it); the listed origins follow it, nothing else.
- **Development server:** its loopback framing (no `X-Frame-Options`, loopback ancestors on every route) is unchanged; granted origins are added after the loopback ones.
- **Test without a consumer:** no module declares a route, and production code carries no test hook. The integration test starts a second app process (`startClubDomainApp`) with a QA preload (`node --import`) that appends one DI registrar to the platform's registrar slot and declares four routes, as a module's `di.ts` would.

## Files changed

- `packages/core/src/frame-policy.ts` (new) + `src/__tests__/frame-policy.test.mjs`; `packages/core/src/index.ts`
- `packages/app/src/modules/club_core/lib/frameable-routes.ts` (new) + `lib/__tests__/frameable-routes.test.ts`
- `packages/app/src/modules/club_core/services/frameable-routes.ts` (new) + `services/__tests__/frameable-routes.test.ts`
- `packages/app/src/modules/club_core/di.ts` (installs the resolver)
- `packages/app/src/proxy.ts`, `packages/app/next.config.ts`
- `packages/app/.ai/qa/tests/platform/ISSUE-1895-per-route-framing.spec.ts`, `packages/app/.ai/qa/tests/_fixtures/framing-probe/preload.mjs`
- `packages/app/src/modules/club_core/README.md`, `BACKWARD_COMPATIBILITY.md`

## Commands and results

- `yarn workspace @vereino/core test`: 333 passed, 100 % lines/branches/functions (`frame-policy.ts` first reported 97.83 % branches for a `finally` V8 counts as a branch; rewritten without `try/finally`).
- `npx jest` on the two new `club_core` test files with coverage: 12 passed, 100 % on both files.
- `yarn generate`, `yarn typecheck`: passed.
- `yarn test:integration:vereino --filter ISSUE-1895`: 5 passed on the first run (inert seam on the shared app; declared, empty, invalid, slow and unlisted routes on a second process; a Chromium frame shows the allowed route and refuses `/embed/qa-empty`, `/login` and an unlisted site). The trailing `[server] ... exit code 143` line is the runner stopping the server.
- `yarn test:integration:vereino --filter ENG-TEST-11` (existing security headers): 5 passed.
- `yarn verify`: first run failed at `lessons:check` (lesson area `security` is outside the router taxonomy; changed to `debugging`); `yarn verify --from lessons:check` passed every remaining step.

## Open problems / next steps

- A consumer (the Enterprise `municipality_view` module) declares a route under `/embed` and resolves its origins.
