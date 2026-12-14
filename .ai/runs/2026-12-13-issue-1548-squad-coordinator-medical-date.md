# Run — #1548 squad: a coordinator enters a player's medical date on the phone

- **Trigger:** cezar `vereino-issue` run `fb8fb009-fafa-4df2-bac9-d499983daf74`, issue labelled `cezar` (2026-12-13).
- **Issue:** #1548 (M-23 squad, D-031 §3; filed by the gap analysis of #1541). No spec needed (existing routes and command of #682).
- **Branch:** `feat/issue-1548-squad-coordinator-medical-date`.
- **Skill:** `om-auto-fix-issue` with the repo-local override (claim owned by this run).

## Steps

1. Duplicate guard: no other queued/running run for #1548. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the issue, the mockup (`docs/ux-concept/mockups/app.ts` `screenSquad`, keys `m.squad.*`), the roster page,
   `useMedicalStatuses`, the people routes `GET /api/people/persons/{id}` (the `medical` block only for a writer) and
   `PUT /api/people/persons/{id}/medical`, and the club `MedicalSection` / panel `MedicalPanel` clients.
3. Added `groups/components/club/MedicalDateSheet.tsx`: a bottom sheet (the roster's `FormFrame`) that reads the
   person's `medical` block and lock token over HTTP, saves the date with the lock header and
   `x-om-forbidden-redirect: 0`, shows a refusal (e.g. 409 `medical_consent_missing`) as text, closes through the
   platform conflict bar on a stale lock, disables the field without a consent, and reads "not yours" when the person
   read carries no `medical` block or is refused. Required field per #1331 (`RequiredMark`, `aria-required`,
   `RequiredNote`, `ErrorSummary`, `fieldProblemProps`, `FieldErrorMessage`, `focusFirstProblem`).
4. `ClubGroupPage.tsx`: `useHasFeature('people.medical.manage')` (the existing `POST /api/auth/feature-check` hook)
   decides "may write"; each participant with a chip gets "Medical date"; the hint above the roster reads the
   coordinator text for a writer, the coach text otherwise; a save flashes "Date saved" and refreshes the statuses.
5. en/pl catalog keys under `groups.club.medical.*` (Polish follows the module's "orzeczenie" wording).
6. Integration test `ISSUE-1548-coordinator-medical-date-phone` (coordinator write, required-field summary, conflict,
   no-consent state, axe light/dark, coach read-only with the hint, no 403 response).

## Decisions

- No `nullWhenForbidden`: neither read goes through a throwing react-query `queryFn` on 403 — the person read uses
  `apiCall` (status, not throw) and maps 403/404 to "not yours"; the save's 403 is caught in the submit handler. The
  issue's requirement (no 403 toast) holds; the test asserts the page receives no 403 at all.
- The coordinator hint says the family "gets a reminder before it expires" instead of the mockup's "a month before and
  on the day" for the guardian: the reminders job (TEST-O02) sends the month-before reminder to a minor's guardians and
  the day-of reminder to an adult participant, so the mockup wording was not accurate.
- A stale lock uses the platform conflict bar (as the roster's membership sheets do) rather than a custom in-sheet text.

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — ok.
- `yarn test:integration:vereino --filter ISSUE-1548` — 1 passed (36.9s; first run).
- `yarn test:integration:vereino --filter TEST-O01` (the coach's roster with medical chips and axe) — 2 passed.
- `yarn verify` — failed at `format:check` (`MedicalDateSheet.tsx is not formatted`); `yarn format`, then
  `yarn verify --from format:check` — all steps passed (earlier steps passed in the first run; lint showed only two
  pre-existing warnings in untouched files).
- `yarn guard` — no blocking finding.

## Open problems / next steps

- None known.
