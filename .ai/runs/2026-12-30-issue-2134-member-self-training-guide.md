# Run: a guide for members who train themselves (#2134)

- **Trigger:** cezar `vereino-issue` run (task `7a5999ee`), issue #2134 labelled `cezar` by the owner.
- **Issue:** https://github.com/wladku/Vereino/issues/2134 (gap analysis round 5, P59,
  `.ai/analysis/2026-12-30-gap-analysis-round-5.md`; owner decision 2026-12-30; Ask First: none).
- **Spec:** none (docs and a pure helper; no contract, schema or module change).
- **Branch:** `feat/issue-2134-member-self-training-guide`.

## Goal

A short guide for members who train themselves (sessions, declarations, "Awaiting guardian confirmation", absences),
in English and Polish, and `clubHelpGuideHref` returns it for a participant while the five roles keep their guides.

## Steps

1. Duplicate guard (`/api/v1/runs`): the only other run for #2134 (`92aa9ee1`) was cancelled. Claimed the issue
   (assignee, `in-progress`, 🤖 comment).
2. Re-checked the P59 references on `main`: `packages/core/src/club-help.ts` returned null for a reader without a
   guided role; `docs/help/en/README.md:3` addressed only the people who run a club.
3. The guide's texts come from the catalogs: `activities.club.actions.*` (Attending, Not attending, Report absence,
   Withdraw the absence), `activities.club.session.needsGuardian` / `guardianOnly`, `activities.club.declaration.pending`,
   `activities.absenceNotices.*` (Absences, Report an absence, Reason, Report, Withdraw the notice). The own
   absences live on Profile (`activities.injection.club-own-absences`, REQ-AN02).
4. `docs/help/{en,pl}/training-yourself.md`; both language indexes and `docs/help/README.md` list it.
5. `CLUB_HELP_GUIDES` gains `{ role: 'participant', file: 'training-yourself.md' }` last; `ClubProfilePage`'s Help
   section adds `participant` to the roles when `GET /api/people/me` answers `isParticipant: true` (an active
   participant membership today), as it already adds `guardian` for wards.
6. Tests: `packages/core/src/__tests__/club-help.test.mjs` (participant fallback; each of the five roles wins over
   `participant`; the existing "missing file" test now covers the new guide); integration
   `people/ISSUE-2134-participant-help-guide.spec.ts` (the family's 16-year-old, pl and en, 375 px).

## Decisions

- A new pseudo-role `participant` rather than mapping the `self` context: every member with a person record holds
  `self` (coaches, guardians, facility attendants too), while `isParticipant` is exactly "trains in a group today". A
  facility attendant who does not train keeps getting only the index.
- `participant` is last in the list: a parent who also trains gets the guardian guide; the index is always beside it.

## Commands and results

- `yarn workspace @vereino/core test`: 420 tests, 420 pass, coverage 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter ISSUE-2134`: 1 passed (6.5m).
- `yarn verify`: first run failed at `format:check` (two new test files unformatted); `yarn format`, then
  `yarn verify --from format:check`: all 21 steps passed. `lint` reports one existing warning in `packages/core/src/club-url.ts` (unused disable directive, untouched here).

## Open problems

None.

## Next steps

None.
