# Run: #922 — parent lifts, phase 1 (E32-S02)

- **Goal and trigger:** cezar task 0f54095d (`om-auto-fix-issue 922`), 2026-11-29: build phase 1 of
  `.ai/specs/2026-11-28-vereino-parent-lifts.md` (REQ-LF01…REQ-LF13, TEST-LF01…TEST-LF13) and open a ready PR; never
  merge.
- **Issue / spec / branch:** #922 (epic #918) · spec merged in #920 · `feat/issue-922-parent-lifts`.
- **Ask First:** the module `lifts`, its migrations, `people.join_lifts_at` and `club_core.lifts_enabled` are approved by
  the `## Default applied` comment on #919 (Q-LF01…Q-LF03, Q-LF05…Q-LF12) as the issue records; Q-LF04 (notice text,
  lawyer) stays open — the build ships a placeholder notice behind the club switch.

## Steps

1. Claimed #922 (assignee, `in-progress`, `🤖` claim comment naming the worktree and branch); renamed the task branch.
2. `people`: the self consent `joinLifts` (`join_lifts_at`, profile switch M-P6 with a withdrawal confirmation, club
   wording key `join_lifts`), `personDirectory.liftsConsents` / `phonesOf`, the event
   `people.persons.self_consent_withdrawn`, `lifts` in the departure and data-export contributor lists; erasure clears the
   consent. `club_core`: `lifts_enabled` (settings, form field "Parent lifts" with the switch-off confirmation that reads
   `GET /api/lifts/impact` by URL). `activities`: the member spot `vereino:club:occurrence:member-sections`.
3. `lifts`: four tables (offers with the seat check constraint and the one-open-offer partial unique index; requests;
   passengers with the one-active-request-per-child partial unique index; notice acknowledgements); pure rules
   (transitions, seats, pickup times, circle, chat summary, export rows) at 100 % coverage; commands for offers,
   requests (accept/decline/propose/accept-proposal/decline-proposal/withdraw/end/confirm/send), the notice, the phone
   reveal audit, and the system reactions (lifts off, session cancelled/moved, consent withdrawn, daily purge);
   routes with `metadata` + `openApi`; notices through the foundation dispatch (14 e-mail templates + in-app types, no
   child's name, place or phone); departure/export/club-data contributors; ACL `lifts.use` on the `member` role.
4. Migrations by `yarn db:generate` (offline, from the snapshots). The `club_core` snapshot is in mixed style (lesson
   `db-generate-snapshot-style-and-public-block-scope`): restored from git, the column block inserted by hand, a second
   `db:generate` reported no changes. `down()` written by hand for `lifts`; `lock_timeout` on the two ALTERs.
5. Member UI: M-P1 section with the sheets (M-P2), my lift with `tel:` **Call** (M-P3), the Today tile (M-P4).
6. Isolation inventory `lifts.json` + `seed-lifts.ts` (every route; `route-isolation:check` 0 problems).
7. Integration tests TEST-LF01…TEST-LF13 (`.ai/qa/tests/lifts/`), run locally one id per run (first with the build).

## Decisions

- **Every write acts as the caller's own person:** `authorizeScoped` with the `self` grant and the caller's person as
  the target; whether that person is the driver, the requester or a consenting guardian of a passenger is the
  record-level check in the command (404 otherwise). Never a role name.
- **Notices are enqueued in the command's transaction and published after the commit** (the dispatch contract), rather
  than from an event subscriber; the `lifts.*` events are still emitted.
- **Seats change by a targeted SQL update** (`adjustSeatsTaken`) so an acceptance never bumps the offer's `updated_at`
  (LF-D04); the offer row is locked first; the check constraint and the unique index are mapped to 409s.
- **Additive within `lifts` beyond the spec text:** `POST /api/lifts/requests/{id}/send` (the guardian's choice for a
  `returned` request, LF-D09, which the route table did not list) and `returnPickupPlace` / `returnPickupTime` on a
  "both" offer — a single pickup time cannot satisfy both the `to` (before the start) and the `from` (after the end
  minus 30 min) rule; found by the first TEST-LF03 run.
- **Phone reveal audit:** one action-log entry (`resource_kind = lifts.phone_reveal`, ids only) per lift and viewer,
  deduplicated by reading the unencrypted action-log columns.
- **Polish copy says "termin"** (the glossary retires "zajęcia"); the directions are "Dojazd" / "Powrót".
- Phase 2 (Transport tab, counts, `lifts.transport.view`, `declaredPresent`, row badges) is not built.

## Files changed

`packages/app/src/modules/lifts/**` (new), `people` (entity, validators, events, self command, member profile,
person directory, data export, departure, erasure, club clock, profile page, i18n, migration, snapshot), `club_core`
(settings lib/entity/service/command/route, consent texts, settings form, i18n, migration, snapshot), `activities`
(session page spot), `packages/core/src/roles.ts`, `src/modules.ts`, `vereino-modules.json`, `docs/compliance/ropa.md`
(A19), `docs/compliance/retention.md` (R26), QA fixtures and tests, the spec status line and changelog entry, lesson
`scoped-entity-id-is-unset-until-flush`.

## Commands and results

- `yarn typecheck`, `yarn typecheck:qa`, `eslint` on the changed modules: clean.
- `yarn test` (197 suites, 2472 tests) and `yarn test:scripts`: green, coverage thresholds held.
- Integration, local (`yarn test:integration:vereino --filter <id>`): TEST-LF01…TEST-LF13 all passed;
  `VEREINO_ISOLATION_MODULES=lifts … --filter ISSUE-628` passed.
- Failures met on the way (fixed): 422 `lifts_pickup_time_invalid` for a "both" offer (one time for two directions);
  500 `ValidationError: Value for LiftPassenger.requestId is required` (database-generated id, lesson added); test-side:
  a guardian's full name taken for a child's, a token ended by `signInBrowser`, a departure blocked by
  `ward_without_guardian`, an anonymisation blocked by `account_open` / `active_guardianship`.
- `yarn verify`: one full run, all 24 steps passed (after a lint fix in TEST-LF07). `yarn guard`: no blocking
  findings. The older E02-S03 (exact consents object, now with `joinLifts`) re-run locally: 7 passed.

## Open problems / next steps

- Q-LF04 (notice text and legal basis) with the lawyer; clubs keep `lifts_enabled` off until then.
- The spec's per-user write rate limit (*Abuse and failure modes*) is not built; follow-up.
- Phase 2 of the spec (Transport tab and counts) in its own issue.
