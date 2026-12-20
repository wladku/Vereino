# Run — issue #1581: coach-to-coach cover requests (coach substitutions spec, phase 1)

- **Goal and trigger:** cezar run `759a27a6-83c4-4d5b-98a0-99f84a407537` (label `cezar` on #1581, 2026-12-13), skill `om-auto-fix-issue`, feature route.
- **Spec:** `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md`, *Implementation Phases → Phase 1*. Ask First Q-CS09 (migrations, routes, events, notification types, push entries, club job key) approved by the owner on #1542 (2026-12-13).
- **Branch:** `feat/issue-1581-coach-asks-for-cover`.

## Steps

1. Duplicate guard: no other queued or running run for #1581. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read the spec and the existing substitution code (`commands/substitutions.ts`, `lib/substitutions.ts`, `services/substitutions.ts`, `services/unstaffed-warning.ts`, `commands/jobs.ts`), the club settings plumbing in `club_core` and the push allow-list in `web_push`.
3. Data layer: entity `CoverRequest` (`activities_cover_requests`, partial unique index on open/accepted per session), `club_core_club_settings.cover_confirmation`, offline `yarn db:generate` (two migrations, tidied: lock timeout, full `down`; a second `db:generate` reports no changes), encrypted note, pure rules `lib/cover-requests.ts` with 100 % unit coverage, error codes, validators, events.
4. Commands: `applySubstitution` and the busy check moved from `commands/substitutions.ts` to `services/substitution-writes.ts` (the assignment's behaviour unchanged; TEST-010 rerun); `activities.cover_requests.open|accept|confirm|decline|withdraw|settle`; the `superseded` step in assign, absence, take-over, move (`occurrences.update`), cancel and the departure hand-over; departure erasure clears the person's notes.
5. Effects: five notification types (`cover_offered`, `cover_accepted`, `cover_confirmed`, `cover_declined`, `cover_still_open`) with `titleWithClub` siblings, four subscribers, three push allow-list entries (`session_changes`, activity/date/time only), club job `activities:cover-requests` (15 min) with worker, setup and CLI `activities settle-cover-requests`; `ISSUE-629` raised (`CLUB_JOBS` + `activities:cover-requests`, `SWEEP_SCHEDULES` 37).
6. Routes (OpenAPI, per-method metadata), isolation inventory and seed; phone UI: "Ask for cover" + request state + "Withdraw" in the coach block, `/club/cover-requests/[id]`, the Today tile's cover rows, the club setting field; en/pl catalogs.
7. Integration tests TEST-CS01…CS04, CS08 written and run locally; fixes found by them committed.

## Decisions

- **One page for the offer and the confirmation** (`/club/cover-requests/[id]`): a coach of another group gets "This is not your session" on `/club/occurrences/[id]`, so the candidate cannot act there. The coach's own request stays in the session's coach block. Recorded in the spec's changelog file.
- **Every free candidate is notified at once**: "same section first" has no observable effect on simultaneous notices.
- **Q-CS06 (push for `substitution_assigned`) left out**: Q-CS09 approved three push entries; a fourth would go beyond the approval. Suggested as a follow-up.
- **Who reads a request** (in order): requester, acceptor, a free candidate while open, a confirmer — so a coordinator who also coaches takes an offer like any colleague.
- **Expired request at the deadline** unassigns only a session that has not started yet; a late job run just expires it.
- **Today reads** `for=me` after the `activities.coach` feature check (a club coach without a group has no `coach` context) and `for=confirm` only for a coordinator or administrator context, so Today never gets a 403.

## Files changed

`packages/app/src/modules/activities/` — `data/entities.ts`, `data/validators.ts`, `encryption.ts`, `events.ts`, `notifications.ts`, `cli.ts`, `lib/cover-requests.ts` (+ test), `lib/club-jobs.ts`, `lib/club-tables.ts`, `lib/error-codes.ts`, `commands/cover-requests.ts`, `commands/substitutions.ts`, `commands/occurrences.ts`, `services/substitution-writes.ts`, `services/cover-requests.ts`, `services/cover-notice.ts`, `services/directory.ts`, `services/club-setup.ts`, `services/departure-contribution.ts`, `subscribers/notify-cover-*.ts`, `workers/settle-cover-requests.ts`, `api/shared.ts`, `api/occurrences/[id]/cover-requests/`, `api/cover-requests/**`, `components/club/{cover-client.ts,CoverRequestBlock.tsx,CoverRequestPage.tsx,CoverRequestsToday.tsx,CoachSessionBlock.tsx}`, `frontend/club/cover-requests/[id]/`, `widgets/injection/club-today/widget.client.tsx`, `i18n/*.json`, `migrations/`. `club_core` — setting across lib, entity, command, service, route, form, i18n, migration. `web_push` — allow-list, templates, test. Tests — `packages/app/.ai/qa/tests/_fixtures/cover-requests.ts`, `activities/TEST-CS01…CS04, CS08`, isolation inventory and seed, `ISSUE-629`.

## Commands and results

- `yarn db:generate` → `activities` and `club_core` migrations; second run: no changes.
- `yarn verify` → all 15 steps pass (first run stopped at `format:check` for test files written mid-run, then at `glossary:check`: `web_push.push.coverAccepted.title` used the retired term "zajęcia" → "termin"; resumed runs green; a final single full run after the integration fixes: **all 27 steps passed**).
- `yarn test:integration:vereino --filter <id>`, one id per run:
  - TEST-CS01: failed twice — the test read with the winner's token (test bug), then `confirm` answered 404 because the id peek used the strict decision schema with `updatedAt` in the body (`Error: {"error":"The record was not found."} Expected: 409 Received: 404`); fixed → **1 passed**.
  - TEST-CS02 **1 passed**; TEST-CS03 **1 passed**.
  - TEST-CS04: failed on axe `color-contrast` (muted hint inside `Notice`, light) and then on Today (a club coach without a group has no `coach` context: `expect(locator).toHaveAttribute('data-role', 'candidate')`); fixed → **1 passed**.
  - TEST-CS08 **1 passed**; reruns E06-S13 (TEST-010) **1 passed**, ISSUE-629 **2 passed**, ISSUE-483 **1 passed**, ISSUE-628 **1 passed**.

## Open problems

- Push delivery itself is covered by the allow-list unit tests only (no push subscription in the integration tests).
- L-CS01…L-CS03 (lawyer list) block only the production release of the texts and data.

## Next steps

- Phase 2 (who closed the session, coach corrections) and phase 3 (hours, monthly summary) are separate issues.
- Follow-up: Q-CS06 push of `activities.substitution_assigned` needs the owner's yes beyond Q-CS09.
