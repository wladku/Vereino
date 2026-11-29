# Run: fix the failing merge-train integration checks of PR #926 (#922)

- **Trigger:** cezar task `om-auto-fix-pr 926` — label `merge-train-failed`, required checks `integration`, `integration (shard 4/8)`, `integration (shard 7/8)` failed (run 46216440888).
- **Issue / PR / branch:** #922 / #926 / `feat/issue-922-parent-lifts` (worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:feat/issue-922-parent-lifts`).
- **Base:** the PR head already contained `main` at `ca931f05`; no merge needed.

## Failures (verbatim from CI)

1. Shard 4/8, `foundation/ISSUE-629-retire-club-schedules.spec.ts` (TEST-M06): `expect(await sweepScheduleCount()).toBe(SWEEP_SCHEDULES)` — `Expected: 23, Received: 24`.
2. Shard 7/8, `people/ISSUE-483-today-and-session-without-refusals.spec.ts`: `guardian on /club (pl, 375 px)` — `+ "GET /api/lifts/my?summary=today 404"`.

## Root cause and decisions

1. The PR declares a new club job type `lifts:daily`, so `retire-club-schedules` creates one more system sweep schedule. A real, intended change: the test constant goes to 24 with the job named in its comment (same as #830 did for enrolment).
2. The lifts Today tile and session section mount for every member (the `/club` spots ignore `metadata.features`) and read lifts routes that answer 404 `lifts_disabled` while the club switch is off (spec: every lifts route 404 while off — kept). Fix on the client: both widgets read `club.liftsEnabled` from the member profile (`/api/people/me`, already in this PR) and make no call while it is off — the Today spot already passes `profile`; the session page's member spot context gains `liftsEnabled`, and `activities`' `ClubProfile` type gains the optional field. No route, schema or contract change.
3. Third repeat of lesson `club-spot-widgets-hide-themselves-when-refused` (#238, #830, #926): recorded and promoted to a rule in `AGENTS.md`.

## Files changed

- `packages/app/.ai/qa/tests/foundation/ISSUE-629-retire-club-schedules.spec.ts`
- `packages/app/src/modules/lifts/widgets/injection/club-today/widget.client.tsx`, `widget.ts`
- `packages/app/src/modules/lifts/widgets/injection/session-lifts/widget.client.tsx`
- `packages/app/src/modules/activities/components/club/ClubSessionPage.tsx`, `club-client.ts`
- `.ai/lessons/club-spot-widgets-hide-themselves-when-refused.md`, `AGENTS.md`

## Commands and results

- `yarn typecheck` — clean (after `yarn install --immutable` and `yarn generate` in the fresh worktree).
- `yarn test:integration:vereino --filter ISSUE-483` — 1 passed (1.5m).
- `--filter ISSUE-629-retire` — 1 passed (1.8m).
- `--filter TEST-LF01` / `TEST-LF02` / `TEST-LF08` / `TEST-LF09` — 1 passed each.
- `yarn lessons:check` — valid.
- `yarn verify` — all 24 steps passed. `yarn guard` — no blocking findings (warning: `AGENTS.md` changed).

## Open problems / next steps

- None from this run; the merge train picks the PR up again once the new head's checks are green. `needs-qa` stays.
