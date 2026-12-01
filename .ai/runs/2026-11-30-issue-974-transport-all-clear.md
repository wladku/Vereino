# Run: #974 — Transport shows the all-clear when nobody confirmed attendance; staff empty-state copy

- **Trigger:** cezar `vereino-issue` run (om-auto-fix-issue), issue #974 labelled `cezar` by the owner.
- **Issue / branch:** #974 (epic #918), `fix/issue-974-transport-all-clear-empty-state`.
- **Spec:** `.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md` (REQ-LF14, REQ-LF15, M-P5); changelog file
  `.ai/specs/changelog/2026-11-28-vereino-parent-lifts/2026-11-30-issue-974-unanswered-and-empty-state.md`.

## Root cause

- "Without a lift" counts only children who count as present (`declaredPresent`). Under the `confirm` declaration
  kind nobody is present before anyone answers, so the list was empty and the tab printed the all-clear; the row badge
  was hidden (count 0), which also read as "sorted".
- `SessionLifts` printed `lifts.section.empty` ("Nobody offers seats yet. Offer seats or ask for a seat.") under the
  "Offers" heading's own `lifts.section.noOffers` text, and to a caller who has no "ask for a seat" button (a coach).

## Changes

- `activities/lib/policy.ts`: `awaitsAnswer(kind, row)` — under `confirm` no coach's mark and no final yes/no;
  never under `absence_only` (out of scope to change). Unit-tested.
- `activities.occurrenceFacts`: new additive method `attendanceAnswers` → `{ present, unanswered }` per session;
  `declaredPresent` now derives from it (unchanged result).
- `lifts`: `services/directory.attendanceAnswers`, `services/transport` adds `attendance: { present, unanswered[] }`
  to the transport view and `unanswered` to each counts item (both additive response keys, OpenAPI updated);
  `lib/transport.withoutLiftState` decides the text of the "Without a lift" block (`missing`, `all_covered`,
  `covered_so_far`, `nobody_confirmed`, `nobody_present`). The all-clear shows only when someone is present and
  nobody owes an answer.
- UI: `SessionTransport` lists "No attendance answer (N)" with short names and the state text per direction;
  the row badge widget adds "No attendance answer: N" (info) next to "Without a lift: N" (testids `lifts-row-badge`,
  `lifts-row-unanswered`, each wrapped in a span). `SessionLifts`: `lifts.section.empty` is only the call to action
  ("Offer seats or ask for a seat."), `lifts.section.emptyOfferOnly` ("Offer seats.") when the caller has no child on
  the roster (same condition as the "ask" button), so "Nobody offers seats yet" shows once.
- i18n en/pl: new keys `lifts.section.emptyOfferOnly`, `lifts.transport.{coveredSoFar,nobodyConfirmed,nobodyPresent,
  unanswered,badgeUnanswered}`; `lifts.section.empty` reworded.

## Decisions

- Used the caller's children on the roster (`myWardsOnRoster`), not `role.staff`, for the empty-state text: it is
  the same condition that shows "Ask for a seat", so a coach who is also a guardian of a rostered child keeps both.
- Unanswered children are shown in addition to the "Without a lift" list (one list per session, not per direction).
- Contract addition is additive (new DI method and response keys); no migration, no data model change.

## Tests

- `npx jest src/modules/lifts/lib src/modules/activities/lib/__tests__/policy.test.ts`: 57 passed; `policy.ts` and
  `transport.ts` 100 % lines/branches/functions.
- `yarn generate` + `yarn typecheck`: 0 errors.
- `yarn test:integration:vereino --filter TEST-LF14`: 1 passed (extended: second match nobody answered, coach offers
  3 seats → `attendance.present 0`, six unanswered, "Nobody has confirmed attendance yet." in both directions, no
  all-clear; en/pl, 375 px, light/dark axe).
- `--filter TEST-LF08`: 1 passed (extended: coach sees "Offer seats.", guardian sees both actions, "Nobody offers
  seats yet" once).
- `--filter TEST-LF15`: 1 passed (counts carry `unanswered`; S3 card shows "No attendance answer: 6").
- `yarn verify`: see the PR.

## Open problems / next steps

- None known. Trainings with absence-only reporting are unchanged (out of scope per the issue).
