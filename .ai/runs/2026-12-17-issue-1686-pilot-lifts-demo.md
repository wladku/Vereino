# Run: issue #1686 — a near away match and a lifts demo in pilot clubs

- **Trigger:** Cezar run `a4475129-6ada-4b31-a526-258e5e304936` (`om-auto-fix-issue`, workflow `vereino-issue`), issue labelled `cezar` on 2026-12-17.
- **Issue:** https://github.com/wladku/Vereino/issues/1686 (owner `wladku`; `feature`, `priority-medium`, `risk-low`).
- **Branch:** `feat/issue-1686-seed-pilot-away-match-lifts`.
- **Spec:** `.ai/specs/implemented/2026-12-14-vereino-pilot-club-refresh.md` (reused; phase 4, PF-REQ-13, PF-AC-08, TEST-PL08).

## Goal

A pilot club seeded by `seed-pilot` (and kept current by `--refresh`) can demo parent lifts: a match two to four days
ahead in a group of the test parent's children, open for lifts, and — with a profile flag, on by default — lifts on,
an open offer and an open request so the coach's Transport tab is not empty.

## Steps

1. Duplicate guard: the only run for #1686 is this one. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the seed (`club_core/lib/pilot-seed/*`, the contributors of `club_core`, `people`, `activities`), the refresh
   (`refresh.ts`, `activities/services/pilot-refresh.ts`), and the `lifts` module (entities, commands, circle,
   directory, notice).
3. Foundation types: `PilotPlanVenue`, `venue` on matches, `calendar.liftsMatches`, `PilotPlanLifts` (`plan.lifts`),
   step `lifts.demo` after `activities.sessions`; refresh: `away` on sessions, `liftsEnabled` and `liftsJoinedIds` facts,
   `venue` on one-offs, `liftsMatches` and `liftsDemo` on the plan, step `lifts.refresh_demo`.
4. Pure plan: `liftsMatchDay` (first Saturday/Sunday of anchor+2…+4, else +4), `liftsMatchTimes`, the lifts matches per
   test group in the calendar, `buildPilotLifts` (guardians of group 1's 2nd and 3rd child), profile flag `lifts`
   (default true), summary `liftsMatch` and `lifts`; refresh: lifts match per test team group without a planned away
   match in the next four days, the demo while lifts are on (first two joined families, never the test parent), away
   matches out of the regular upcoming match, a past away match closed with the club winning, summary `liftsMatch`.
5. Writers: `activities` writes the near matches at a typed venue (`is_away`, no place); `club_core` sets
   `lifts_enabled` once (`lifts:switch`) and gives the refresh `liftsEnabled`; `people` sets `join_lifts_at` of the two
   families (`lifts:consent:<person>`, ledger entity `PersonConsent` so the `Person` counts of TEST-PL01 stay) and
   reads `liftsJoinedIds`; new `lifts/services/pilot-seed-contributor.ts` writes notice acknowledgements, the offer, the
   request and its passenger directly (no event, no notice), adopting existing rows by their natural keys.
6. Unit tests: new `pilot-seed-lifts.test.ts`; existing refresh/plan/foundation tests updated for the new fields.
7. Integration: new TEST-PL08; TEST-PL04 excludes the near match from the series sessions; the seed fixtures count the
   four `lifts` tables and `moveClubBack` shifts their `session_end_at`.
8. Docs (`docs/ops/clubs.md`), `BACKWARD_COMPATIBILITY.md` (additive profile key and output keys), spec phase 4 and its
   changelog file.

9. TEST-PL08 local runs: (a) the test parent's view is empty until the parent joins lifts (`occurrenceLiftsView`
   returns the empty view to a non-member) — the test now does the presenter's one toggle (`PUT /api/people/me`
   `joinLifts`) first; (b) the Transport tab's "without a lift" lists only children counted present, and a match's
   declaration kind is `confirm`, so nobody was present — the seed and the refresh now write a guardian's final "yes"
   (`lifts:yes:…`, `activities/services/pilot-declarations.ts`) for every child of the near match but the test parent's.

## Decisions

- **The open question (seeded consent for the test family under D-046).** `join_lifts_at` is a timestamp with no
  source and no consent event, so the issue's own fallback applies: the test parent's consent is not seeded (the
  presenter turns on "Join lifts" in the profile); everything else is seeded. The two fully fictional families get
  `join_lifts_at` like the guardianships' seeded `regulations`/`trips` consents. The refresh never writes a consent: it
  uses only families who already joined, else warns `no_lifts_families:<group>`.
- **The date rule.** The issue's "next Saturday, or Sunday when the anchor is Friday or Saturday" and its acceptance
  "2–4 days ahead on each weekday" conflict (Monday → Saturday is 5 days, Saturday → Sunday 1). The acceptance wins:
  the first weekend day of anchor+2…+4, else the fourth day (Mon → Fri, Sat → Wed, Sun → Thu).
- **No new step module order risk:** `lifts.demo` runs after `activities.sessions` (the match is committed) and before
  `training.outlines`; `pilotSeedModules()` now lists `lifts`.
- **Away matches do not suppress the regular match** (12 days ahead) in the refresh, and are listed apart in the
  summary; a past near match is closed with the club winning (`away` side 3, the score route's rule for away matches).
- Lifts rows are written through the module's entities like the other seed writers (the commands need a signed-in
  person acting as themselves); the encryption subscriber encrypts pickup places and texts on flush.

## Files changed

- `packages/app/src/modules/foundation/lib/pilot-seed.ts`, `foundation/index.ts`
- `packages/app/src/modules/club_core/lib/pilot-seed/{calendar,plan,profile,summary,refresh}.ts`
- `packages/app/src/modules/club_core/services/{pilot-seed-contributor,pilot-refresh}.ts`
- `packages/app/src/modules/activities/services/{pilot-seed-contributor,pilot-refresh}.ts`
- `packages/app/src/modules/people/services/pilot-seed-contributor.ts`
- `packages/app/src/modules/lifts/services/pilot-seed-contributor.ts` (new), `lifts/di.ts`
- Tests: `club_core/lib/__tests__/pilot-seed-lifts.test.ts` (new), `pilot-seed-{plan,refresh,refresh-fees-messages}.test.ts`, `foundation/lib/__tests__/pilot-seed.test.ts`; `.ai/qa/tests/club_core/TEST-PL08-pilot-seed-lifts.spec.ts` (new), `TEST-PL04-pilot-seed-calendar.spec.ts`, `_fixtures/pilot-seed.ts`
- Docs: `docs/ops/clubs.md`, `BACKWARD_COMPATIBILITY.md`, the refresh spec and `.ai/specs/changelog/2026-12-14-vereino-pilot-club-refresh/2026-12-17-issue-1686-lifts-demo.md`

## Commands and results

- `yarn generate` — ok.
- `yarn typecheck` — clean.
- `npx jest src/modules/club_core/lib/__tests__/pilot-seed src/modules/foundation/lib/__tests__/pilot-seed --coverage` — 109 passed; 100 % statements, branches, functions and lines on `club_core/lib/pilot-seed/*.ts` and `foundation/lib/pilot-seed.ts`.
- TEST-PL08 runs 1–4 failed and were fixed (step 9 above, then: (c) the second refresh found the near match as a
  group's "next session" and declared absences on it — `nextSessionOf` now skips away matches). Run 5: `1 passed (2.2m)`.
- `yarn test:integration:vereino --filter <id>`, one id per run, after the last change: TEST-PL04 passed (2.0m),
  TEST-PF01 (2.1m), TEST-PL01 (2.8m), TEST-PF02 (2.3m), TEST-PL07 (2.4m), TEST-PF05 (2.8m), TEST-PL08 (2.2m).
- `yarn verify`: first run failed at `format:check` (three files); `yarn format`, then `yarn verify --from format:check`
  passed every remaining step (test, test:scripts, build included); the steps before it passed in the first run.

## Open problems / next steps

- None. On staging, the next nightly refresh gives each listed pilot a near away match; the first `seed-pilot` of a new
  pilot switches lifts on unless its profile says `lifts: false`.
