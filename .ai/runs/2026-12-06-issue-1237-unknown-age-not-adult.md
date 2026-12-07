# Run: #1237 — an unknown birth date is not an adult (security M-8)

- **Trigger:** cezar `vereino-issue` run `53e03fcc-14f6-40b7-bdd4-903f0bdcada7`, skill `om-auto-fix-issue`.
- **Issue:** #1237 (owner, `cezar`); finding M-8 of the security report #1208 (PR #1226), refs #1223.
- **Branch:** `fix/issue-1237-unknown-age-not-adult`.
- **Spec:** `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` REQ-VD03 (changelog file added).

## Goal

`duties` and `lifts` treated a participant with no birth date as an adult: they could act alone (sign up for a duty
slot, offer a lift) and their guardians were left out. Apply REQ-VD03 as one shared rule for `duties`, `lifts` and
`activities`: an unknown age fails closed.

## Steps and decisions

1. Duplicate guard: no other queued/running run for 1237. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Found the rule in four places: `duties/services/session.ts` `isMinorOn` and `duties/lib/my-duties.ts` `adultOn`
   (unknown = adult), `lifts/services/session.ts` `isMinorOn` (unknown = adult), `activities/lib/policy.ts`
   `isMinorOn` and `activities/lib/activities-rules.ts` `cancellationPersonIds` (already unknown = minor).
3. Added `countsAsMinorOn(birthDate, today)` to `@vereino/core` (`account-policy.ts`, next to `isAdultOn`) and made
   every one of those sites use it. The module `isMinorOn` exports stay as thin delegates so call sites do not move.
   A new export of a Vereino package is additive (no BC impact).
4. Tests: core unit test for the new function (minor, adult, null, undefined, empty); the duties unit test that pinned
   "unknown birth date counts as an adult" now asserts the opposite and that a ward without a birth date makes the
   guardian eligible.
5. Integration fixtures of `duties` and `lifts` give every person a birth date (`birthDateTurning(age)`), so no
   existing integration test depends on the old rule.

## Out of scope (noted for the owner)

`@vereino/core` `audience.ts` (`isMinorContact`, messaging audience) still documents "an unknown birth date counts
as an adult"; it is not one of the modules the issue names and decides who receives a message, not who may act.

## Commands and results

`yarn verify`: all 26 steps passed (unit tests, typecheck, lint, build). No integration test was added or edited; the `duties` and `lifts` fixtures give every person a birth date, so none depends on the old rule.

## Open problems / next steps

None beyond the PR review.
