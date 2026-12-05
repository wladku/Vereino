# Run: issue #1148 — E39-S07 club switcher in the admin panel for staff linked to several clubs

- **Trigger**: cezar task `vereino-issue` (issue labelled `cezar`), run `09af39d6-8207-4874-bc4b-4addd1b5792c`, skill `om-auto-fix-issue`.
- **Issue**: #1148 (owner-authored; epic E39 #1077; unblocked by the owner on 2026-12-05 after #1146 merged). Spec `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` (phase 1 switcher, extended to the panel; D-054, owner decision of 2026-12-03 on #1077).
- **Branch**: `feat/issue-1148-club-switcher-admin-panel`.

## Goal

A staff person whose account is linked to two or more clubs gets the club switcher in the admin panel's top bar.
Picking a club opens that club's own `/backend` through the phase 1 one-time handoff and "Continue as …". The session
is issued there for that club's user, with that club's roles, second factor and staff idle timeout. Nothing changes
for single-club staff.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1148. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run, worktree and branch).
2. Traced phase 1: `ClubSwitcher` (member header spot `vereino:club:shell:header`), `POST /api/account_links/handoffs` (`returnPath`, allow-listed by `returnPathOf`), `redeemHandoff` (second-factor gate, `issueUserSession` with the staff idle timeout). The redeem already applies BR-GA7, and the gate keeps the redirect through `/login/second-factor`.
3. Found the panel spot: the platform `AppShell` renders `backend:topbar:actions` in the top bar.
4. `lib/rules.ts`: `returnPathOf` also accepts `/backend/...`; new `isPanelPath` and `switchLanding` (a panel path is kept only when the club's own user holds a staff role there, `isStaffAccount`; otherwise `/club`). Unit tests in `lib/__tests__/rules.test.ts`.
5. `services/redeem.ts`: reads the host user's own roles (only for a switch with a return path) and lands through `switchLanding`.
6. `ClubSwitcher` takes `variant: 'club' | 'panel'`; the panel variant asks for `returnPath: '/backend'`, uses neutral colours and leaves out "All clubs" and the to-do dots. New widget `account_links.injection.panel-club-switcher` on `backend:topbar:actions`; `yarn generate`.
7. Integration test `packages/app/.ai/qa/tests/account_links/TEST-GA12-panel-club-switcher.spec.ts`.
8. Spec: DD-GA11, *Data Models* (`return_path`), the UI table, TEST-GA12 in the test table, REQ-GA02 trace; changelog file `2026-12-05-issue-1148-panel-club-switcher.md`.

## Decisions

- No new module, route, feature or migration (the issue's Ask First condition is not triggered). The route contract widens only the accepted `returnPath` values (additive; BACKWARD_COMPATIBILITY.md: non-breaking).
- The panel switcher lists every linked club, as the member switcher does. A club where the person holds no staff role still opens, but on `/club`: the redeem decides with that club's own roles only (REQ-GA06), so club A's switcher never learns or reveals B's roles.
- "Logo": the switcher shows the same club mark (initials on the club accent) as phase 1; `me` carries no logo, and adding one would change its contract for no other use.
- The trigger keeps the testid `club-switcher` (member and panel shells never render together), so tests address both alike.

## Files changed

- `packages/app/src/modules/account_links/lib/rules.ts`, `lib/__tests__/rules.test.ts`
- `packages/app/src/modules/account_links/services/redeem.ts`
- `packages/app/src/modules/account_links/api/handoffs/route.ts` (schema description)
- `packages/app/src/modules/account_links/components/club/ClubSwitcher.tsx`
- `packages/app/src/modules/account_links/widgets/injection/panel-club-switcher/widget.ts`, `widget.client.tsx` (new), `widgets/injection-table.ts`
- `packages/app/.ai/qa/tests/account_links/TEST-GA12-panel-club-switcher.spec.ts` (new)
- `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md`, `.ai/specs/changelog/2026-12-02-vereino-guardian-account-across-clubs/2026-12-05-issue-1148-panel-club-switcher.md`

## Commands and results

- `npx jest src/modules/account_links/lib/__tests__/rules.test.ts` — 25 passed.
- `yarn generate` — completed; the widget is in `injection-widgets.generated.ts`.
- `yarn typecheck`, `yarn typecheck:qa`, `yarn lint` (0 errors), `yarn format:check`, `qa-texts:check`, `spec-changelogs:check`, `contracts:check` — clean.
- `yarn test:integration:vereino --filter TEST-GA12` — 2 passed (1.8 min).
