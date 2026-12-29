# Run: #2101 — the coach reminds only the families who have not answered (P48)

- **Trigger:** cezar `vereino-issue` run `577bfb88-6bb1-415d-b9f1-2da8e9ef9cfc` on the `issue.labeled` event of #2101 (skill `om-auto-fix-issue`, repo-local override).
- **Issue:** #2101, source gap analysis round 4 section P48 (PR #2091, still open on 2026-12-29; read from its head).
- **Branch:** `feat/issue-2101-coach-reminds-unanswered-families`.
- **Spec:** club management spec (REQ-017, personal declaration links; `implemented/`); changelog file `2026-12-29-issue-2101-remind-unanswered.md`.

## Goal

"Remind who has not answered" on one session's attendance list: the existing personal declaration link goes to the
unanswered families of that session, at most once per session (also under two parallel requests), and the button then
says when it was sent. Families who answered get nothing. A coach cannot remind for a session outside their groups, nor
for a past or cancelled one. Approved on the issue (Ask First): one new command and route; a migration would need a stop.

## Steps

1. Duplicate guard: no earlier queued or running run for #2101. Claimed the issue (assignee, `in-progress`, claim comment naming this run, worktree and branch).
2. Read P48 and the code it cites: the evening job `activities:send-declaration-reminders` (`services/declaration-links.ts`), the coach's list (`services/attendance-list.ts`, `ClubAttendancePage.tsx`), the payments precedent `payments.order_campaigns.remind`.
3. Implemented (details below), `yarn generate`, `yarn typecheck`, `yarn format`, the lib unit test.
4. Integration test `ISSUE-2101-coach-reminds-unanswered` run locally (result below), then `yarn verify`.

## Decisions

- **No migration for the once-per-session mark.** The reminder is ONE foundation dispatch with one recipient per family and per-recipient link secrets, under the idempotency key `activities:family-reminder:<sessionId>`. `enqueueDispatch` takes a transaction-level advisory lock on the key and the key is unique per organization, so of two parallel requests one writes and the other finds the dispatch (READ COMMITTED) and answers 409 `family_reminder_already_sent`; its transaction rolls back the links it issued. The "sent at" is the dispatch's `created_at`, read through a new additive `foundationDispatch.keySentAt` (business modules may not read the foundation's entities).
- **Recipients = the evening job's owners** (`reminderOwners`): each active guardian of an unanswered participant, or the participant without a guardian. A participant with any answer (also "no") is skipped. A person without an address is a skipped `unreachable` delivery.
- **Who may remind = the check-off grants** (`CHECK_OFF_KINDS`): a coach of the group, the session's assigned coach, the coordinator of the section, the club administrator. A coach of another group: 403 `scope_denied`; another club's session: 404.
- **Refusals:** cancelled, done or started session → 409 `family_reminder_closed`; an `absence_only` session (a training: silence means "expected", D-022, so there is no "no answer") → 409 `family_reminder_not_confirm`.
- **Nobody left to remind** sends nothing and writes no mark (200 `sent: false`), so the button can be used later if somebody's answer is withdrawn.
- **E-mail wording:** the template `activities.declaration_link` gets an optional `fromCoach` param, because its reminder text says "Tomorrow" and a coach may remind days ahead. The new texts avoid the word "coach", so no section vocabulary variants are needed.
- **"Opted out of reminders":** Vereino has no e-mail reminder opt-out. The declaration link template is `optOut: 'never'` (a service message about a session the family takes part in, like the evening reminder), the foundation offers no `preferences` opt-out (`isOptOutAvailable`), and the only reminder preference is the web push category `reminders`, which this e-mail does not use. Nothing to honour today; raised in the PR for the owner.
- The evening job keeps its own per-person reminder (separate key); a coach's reminder does not suppress it.

## Files changed

- `packages/app/src/modules/activities/commands/declaration-links.ts` — command `activities.declaration_links.remind_unanswered`.
- `packages/app/src/modules/activities/services/declaration-links.ts` — `enqueueFamilyReminder`, `familyReminderSentAt`, `publishFamilyReminder`.
- `packages/app/src/modules/activities/api/occurrences/[id]/remind-unanswered/route.ts` — new route.
- `packages/app/src/modules/activities/services/attendance-list.ts`, `api/shared.ts` — `familyReminder { sentAt, offered }` on the list.
- `packages/app/src/modules/activities/lib/declaration-links.ts` (+ test) — `familyReminderKey`, `familyReminderRefusal`, `familyReminderOffered`.
- `packages/app/src/modules/activities/lib/error-codes.ts`, `data/validators.ts`, `emails/templates.ts`, `i18n/en.json`, `i18n/pl.json`.
- `packages/app/src/modules/activities/components/club/ClubAttendancePage.tsx`, `club-client.ts` — the button, its confirmation and the "sent at" line.
- `packages/app/src/modules/foundation/services/dispatch.ts` — `keySentAt`; `publishDispatch` keeps only `tenantId` and `organizationId` of the scope it is given.
- `.ai/lessons/dispatch-publish-takes-only-the-scope.md` — the repeat and the structural fix.
- `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/activities.json` — the cross-club probe.
- `packages/app/.ai/qa/tests/activities/ISSUE-2101-coach-reminds-unanswered.spec.ts` — integration test.
- `packages/app/src/modules/activities/README.md`, `.ai/specs/changelog/2026-10-20-vereino-club-management/2026-12-29-issue-2101-remind-unanswered.md`.

## Commands and results

- `yarn generate` — done.
- `yarn typecheck` — clean.
- `npx jest src/modules/activities/lib/__tests__/declaration-links.test.ts` — 14 passed.
- `yarn test:integration:vereino --filter ISSUE-2101` — run 1 failed: `Error: 1 e-mail(s) "Mecz przypomnienie" to anna-…@example.org` (the server log showed `foundation:dispatch-deliver received a malformed job; skipped`): the command published its dispatch with the whole command result as scope (lesson `dispatch-publish-takes-only-the-scope`, second occurrence). Fixed at the call and in `publishDispatch`, which now copies only `tenantId` and `organizationId`. Run 2 failed on the test itself (`Expected length: 0, Received length: 1`: the cancellation notice e-mail matched by session name; now only e-mails with a `/club/d/` link count). Run 3 failed on the test itself (`occurrence_place_conflict`: the page's match overlapped the training on the pitch; moved to 19:00). Run 4: `1 passed (5.0m)`. Run 5, after adding axe (light and dark) and 375 px / 320 px overflow checks: `1 passed (5.2m)`.
- `yarn test:integration:vereino --filter ISSUE-628` (the isolation inventory gained a probe) — `1 passed (14.0m)`.
- `yarn verify` — first run failed at `format:check` (unformatted new files); after `yarn format`, `yarn verify --from format:check`: `all 21 step(s) passed` (the steps before it passed in the first run). After the last test edit: `typecheck:qa`, `qa-texts:check` (0 problems), `format:check` (0 unformatted).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Owner: confirm that "families who opted out of reminders" needs nothing today (no e-mail opt-out exists), or name the opt-out meant.

## CI fix run (PR #2114, 2026-12-29)

- Trigger: required check `integration (shard 7/12)` failed (run 52430929188, job 162191510366, 47m).
- Failures read from the job log: (1) `ISSUE-136-gathering-time` failed both attempts at its 320 px check: `page wider than 320 px by 17 px: button[data-testid="club-attendance-remind"] right=337 "Przypomnij tym, którzy nie odpowiedzieli"` — a real defect of this PR (the new remind button kept the platform `whitespace-nowrap`); (2) `TEST-FI04-fixture-import-phone-ui` failed once on `toBeFocused()` of the `fixtures-done` heading and passed on retry (reported `flaky`; area not touched by this PR).
- Fix: the remind button gets `h-auto min-h-11 max-w-full whitespace-normal text-left` (lesson `button-label-nowrap-overflows-on-ci-fonts`, second occurrence, promoted to an `AGENTS.md` rule).
- Merged `origin/main` (no conflicts); `yarn generate` + `yarn typecheck` clean.
- `yarn test:integration:vereino --filter ISSUE-136` — `3 passed (4.5m)`.
- `yarn test:integration:vereino --filter ISSUE-2101` — `1 passed (3.1m)`.
- `yarn verify` — all 28 step(s) passed.
