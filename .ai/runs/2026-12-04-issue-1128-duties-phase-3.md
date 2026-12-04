# Run log — issue #1128, volunteer duties phase 3

- **Goal and trigger:** cezar task `7669608c-6cd8-40e1-a831-39c4d7b0cfd4` (`om-auto-fix-issue`, label `cezar` on #1128):
  implement phase 3 of `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` — swap requests after the cut-off,
  reminders, the coordinator's unfilled view and "Poproś o pomoc" (REQ-VD11…REQ-VD13, TEST-VD11…TEST-VD13).
- **Spec / issue / branch:** spec above (phase 3), issue #1128 (epic #1074, story #1079), branch
  `feat/issue-1128-duty-swaps-reminders-unfilled` from `main` at `b52ca505` (phases 1 and 2 merged: #1138 and the
  phase 1 PR).
- **Approvals checked:** module `duties` pre-approved by the owner on #1074 (2026-12-02); phase 3 adds no migration
  (`last_help_request_at` and `replaced_by_signup_id` exist since phase 1), no dependency, no sessionless route, no money
  flow. Q-VD08 and Q-VD09 defaults applied on #1079 (2026-12-03). Q-VD04 (lawyer) gates production enablement only.

## Steps

1. Duplicate guard: no other queued/running run of #1128 (an earlier run `b11a544d…` had stopped on 2026-12-03 because
   phases 1 and 2 were not merged; both are on `main` now). Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Pure rules (`lib/rules.ts`): transitions `request_swap` (confirmed → swap_requested) and `swap` (swap_requested →
   swapped); reminder times (`dayBeforeReminderAt`: 18:00 club time on the club-zone day before; `soonReminderAt`;
   `dueReminder`), `unfilledNoticeDue` (24 h), the 6-hour help rule; `lib/share-text.ts`. Unit tests, 100 % coverage.
3. Commands (`commands/swaps.ts`): `duties.signups.request_swap`, `duties.signups.take_over` (under the slot's row lock:
   the request ends `swapped` with `replaced_by_signup_id`, a new `confirmed` sign-up, `taken` unchanged),
   `duties.slots.request_help` (row lock, 429 `duties_help_too_soon` with `nextAt`, `last_help_request_at` written
   without bumping the version). `duties.send_reminders` in `commands/maintenance.ts` with `services/reminders.ts`.
4. Club job `duties:tick` (every 15 min, `workers/tick.ts`) and its shell twin `yarn mercato duties tick --tenant --org
   [--now]` (`cli.ts`, as `facilities`' job commands), which the integration tests use as the clock.
5. Reads: `GET /api/duties/open` (`services/open.ts`: free places or a swap request, sessions the caller manages by
   grant), `GET /api/duties/counts`; the occurrence view gains `takeOver` (the oldest swap request an eligible caller not
   on the slot may take, ids only).
6. UI: M-D1 **Ask for a swap** / "you stay on the duty" / **I'll take over**; S-D1 tag "Looking for a swap"; S-D2
   `/club/duties/open` (help with the 6-hour wait, **Show phones** for a coordinator, share text in a read-only field
   with **Copy**); row badge `duties.injection.session-row-badge` on `vereino:club:sessions:row-badges`; link from
   `/club/duties`. `ContactsBlock` moved to `slot-parts.tsx` for S-D1 and S-D2. en/pl catalogs (six new notice kinds).
7. Isolation inventory: the five new routes (`foreign-id` for swap-request, take-over, help-request; `read` for open and
   counts with an A and a B occurrence).
8. Integration tests TEST-VD11 (API), TEST-VD12 (tick + mail capture), TEST-VD13 (API + browser, 375 px, en/pl,
   light/dark, axe).

## Decisions

- **The actor is never notified** of their own act (existing `enqueueNotices` rule): the take-over notice reaches the
  volunteer replaced and the coordinators; the taker sees the confirmation in the page's live region.
- **Reminder keys** are `duties:reminder_day|reminder_soon:<signupId>:<starts_at ms>` (the spec wrote
  `duties:reminder:<day|2h>:…`); the slot's start in the key re-arms both reminders after a move.
- **Day-before vs 2-hour reminder:** the day-before one is due from 18:00 the day before until 2 h before the start;
  after that only the 2-hour one, so a late joiner never gets both at once.
- **Unfilled view also lists swap requests** (Q-VD09: "the coordinator sees it on S-D2"), with a count tag.
- **Staff check of lists by grant** (`managesByGrant`) from the slot's group/section snapshots, without loading each
  session's roster.
- **Assignment (Przypisz)** is phase 4; the tick has no expiry step yet.

## Commands and results

- `npx jest src/modules/duties/lib` — 62 passed; `duties/lib` 100 % statements/branches/functions/lines.
- `yarn typecheck` — exit 0. `yarn lint` — first run 13 errors in new files (fixture type, `setState` in an effect, an
  unnecessary assertion); fixed, `eslint src/modules/duties …` 0 errors.
- `yarn glossary:check` — first run 4 problems ("zajęcia" is retired, "termin" instead); fixed.
- `format:check`, `ds:check`, `i18n:check-hardcoded --strict`, `contracts:check`, `route-isolation:check`,
  `qa-texts:check`, `di-commands:check`, `spec-changelogs:check` — exit 0.
- `yarn test:integration:vereino --filter TEST-VD11` — 1 passed; `TEST-VD12` — 1 passed; `TEST-VD13` — 1 passed.
- Regression runs and the full `yarn verify`: see the PR body.

## Open problems / next steps

- Phase 4 (assignments with acceptance, the fairness view) and phase 5 (event-level slots).
