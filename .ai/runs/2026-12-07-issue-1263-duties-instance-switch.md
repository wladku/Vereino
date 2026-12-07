# Run: #1263 duties instance switch `VEREINO_DUTIES` (Q-VD04)

- **Date:** 2026-12-07
- **Trigger:** cezar `vereino-issue` run for issue #1263 (`om-auto-fix-issue`), unattended.
- **Issue:** #1263 — nothing enforced that duties stay off in production until the lawyer answers Q-VD04 (security
  report finding E-3). Owner decision on the issue (2026-12-07): option 1.
- **Spec:** `.ai/specs/implemented/2026-12-02-vereino-volunteer-duty-sign-up.md` (Q-VD04 row, B-D1 step, legal basis,
  rollout); changelog file `2026-12-07-issue-1263-instance-switch.md`.
- **Branch:** `fix/issue-1263-duties-instance-switch`.

## Goal

An instance switch `VEREINO_DUTIES`, off unless set (as `VEREINO_ACCOUNT_LINKS`, `VEREINO_WEB_PUSH`). Off: duties are
inactive in every club, also in clubs that already switched them on; `PUT /api/duties/settings` with `enabled: true`
answers a documented error; the settings page hides the toggle and says why; a club's stored setting is kept and takes
effect again once the switch is set. Staging sets it on; `.env.example`, deploy docs and the spec name it; integration
tests cover both states.

## Steps

1. Duplicate guard (no other run for 1263), claim (assignee, `in-progress`, 🤖 comment), branch renamed.
2. Mapped every read of the duties switch: `services/session.ts` `readSettings` (routes via `assertDutiesOn`, the status
   route, `people.dutiesSwitch`, reminders) and `services/reconcile.ts` `closeWhileDisabled` (settings command, daily job).
3. `lib/rules.ts`: `DUTIES_ENV`, `dutiesInstanceEnabled(env)` (true tokens `1/true/yes/on`), unit tests.
4. `readSettings` now returns `enabled` (= stored and switch), `stored` and `available`.
5. `closeWhileDisabled` acts on the stored setting only, so the switch never closes slots or cancels sign-ups.
6. System reactions (`commands/maintenance.ts`): without the switch every reaction is a no-op (counts `inactive: 1`, no
   notices); the daily purge still runs its retention step and skips the reconciliation.
7. `duties.settings.update`: `enabled: true` without the switch → 409 `duties_unavailable` (new error code, en/pl text);
   off and the cut-off still save.
8. `GET/PUT /api/duties/settings`: `enabled` is the club's own setting, new additive field `available` (OpenAPI updated).
9. Settings form: without the switch the toggle is hidden, a notice (`duties-settings-unavailable`) says why and shows the
   saved setting; a save sends only the cut-off.
10. Integration runner (`scripts/vereino-ephemeral.mjs`) sets `VEREINO_DUTIES=on`; script test updated.
11. Docs: `packages/app/.env.example`, `deploy/vps/env/app.env.example`, `docs/ops/deploy.md` variables table, spec.
12. New integration test `ISSUE-1263-duties-instance-switch` (second app process without the switch).

## Decisions

- **The switch never closes anything.** The owner asked that stored settings be kept and take effect again; closing
  future slots (and notifying volunteers) because of the instance switch would not come back when it is set, so the
  "duties off" reconciliation reads the club's own setting only.
- **Reactions skip, the daily job catches up.** While inactive no notice goes out (session moves, cancellations,
  reminders, assignment expiry). Once the switch is set, the daily job reconciles open slots with their sessions and
  events and the tick ends overdue assignments; a "place changed" notice missed while off is not resent.
- **409 `duties_unavailable`** follows the web push precedent (`push_unavailable`); `available` in the settings response
  likewise follows `GET /api/web_push/config`.
- **`.env.example` keeps the line commented** like the other lawyer-gated switches; local development sets it on.

## Files changed

See the PR diff: `duties` module (rules, session, reconcile, maintenance, settings command and route, error codes,
i18n, settings form, client type), `scripts/vereino-ephemeral.mjs` + test, the new integration test, env examples,
`docs/ops/deploy.md`, the spec and its changelog file.

## Commands and results

- `npx jest src/modules/duties/lib/__tests__/rules.test.ts` — 28 passed.
- `node --experimental-test-module-mocks --test scripts/__tests__/vereino-ephemeral.test.mjs` — 38 passed.
- `yarn test:integration:vereino --filter ISSUE-1263` — first run: the production build failed its typecheck,
  verbatim `src/modules/duties/commands/maintenance.ts(179,9): error TS2322: ... Type 'undefined' is not assignable to
  type 'number'.` (the purge's early return widened its counts type); fixed with an explicit `Promise<SystemRun>`
  return type. Second run: `1 passed (1.8m)`.
- `yarn test:integration:vereino --filter TEST-VD01` (uses the changed settings form) — `1 passed (1.8m)`.
- `yarn verify` — first run failed at `lint` with 4 errors in the new test (`no-unnecessary-type-parameters`,
  `no-unnecessary-type-arguments` on the `offCall` helper); fixed, `yarn verify --from lint` → `all 23 step(s) passed`,
  and `yarn typecheck:qa` re-run after the fix → exit 0.
- `yarn guard` — `No blocking findings.`

## Open problems / next steps

- **Staging must set `VEREINO_DUTIES=on`** (Railway app and worker variables, or `/etc/vereino/app.env` on an own host)
  when this merges, otherwise duties go inactive there; this run cannot change staging variables. The owner's and the
  family sandboxes need the same line in their env to keep duties working.
- Production stays unset until Q-VD04 is answered.
