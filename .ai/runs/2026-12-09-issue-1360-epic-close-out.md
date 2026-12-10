# Run: close-out of the released epics E32, E36–E39 (#1360)

- **Trigger:** cezar run of `om-auto-fix-issue` for #1360 (labels `cezar`, `documentation`; author `wladku`, owner), 2026-12-09. Run id `a2cefa3b-8e74-47a0-a18a-209c6a37b4a8`.
- **Issue / branch:** #1360; branch `docs/issue-1360-epic-close-out` from `main` at `424a91ad5`.
- **Specs** (all `Implemented`, in `.ai/specs/implemented/`): parent lifts (E32, #918), volunteer duty sign-up (E36, #1074), open tournaments (E37, #1075), web push (E38, #1076), guardian account across clubs (E39, #1077).

## Goal

Compare each epic's spec with `main`, file one issue per gap (`cezar` only without an owner decision or Ask First item), tick the epic checklists, check #1347 and close it if fixed, and post a short report on #1360. Building the gaps and the lawyer items are out of scope.

## Steps

1. Duplicate guard: the only run with #1360 in its task was this one. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the five epics. E36–E39 were closed out on 2026-12-06 (#1209, PR #1224). Their follow-ups #1217, #1218, #1219 and #1220 are closed, and their PRs #1229, #1231, #1228 and #1232 are on `main`. E32 was closed out in close-out VI (#1030), but its epic checklist listed only the spec story.
3. Ran mechanical checks on each spec. No acceptance criterion is unticked. Every TEST id in the coverage tables has a test file under `packages/app/.ai/qa/tests` (web push tests are named by issue: `ISSUE-1123-*` … `ISSUE-1287-*`). No `test.skip` or `fixme` is in the five modules' tests.
4. Checked the limits that the #1209 close-out section recorded but never filed against the spec text and the code:
   - **E38, `POST /api/web_push/clicks`.** Only the isolation probe calls it, so there is no behaviour test (204, `clicked_at` set once, 404 `delivery_not_found`). This is a gap: filed as **#1365** (`cezar`).
   - **E38, `web_push status`.** The Users table lists it ("counts per club"), and `cli.ts` has only `vapid init|status` and `audit-cleanup`. This is a gap: filed as **#1367** (`cezar`, `priority-low`). It is scoped to one club (`--tenant --org`), so it needs no new system-scope read. A read across clubs would be Ask First and is out of scope.
   - **E38, no `people.departure.web_push` contributor.** Not a gap. Departure deletes the platform user (`people/services/departure-accounts.ts` → `closeAccount` → `auth.users.delete`), and `web_push/subscribers/user-deleted.ts` then deletes the person's subscriptions.
   - **E38, WP-AC-11 (push off).** Only unit tests cover it, and **E37, TEST-OE02 (production flag)**, likewise. Both are accepted: the integration runner starts with the feature on. No issue filed.
   - **E39, TEST-GA04.** The spec asks for the staff idle timeout "on both sessions", but the test checks only club A's token. **TEST-GA05** asks for "every `account_links` route as each A role", but `merges`, `merges/confirm`, `merges/requests` and `memberships/{id}` are not called. Both are filed as **#1366** (`cezar`; tests only).
5. Updated the epic checklists:
   - **#918:** added the build stories #922, #923, #942, #974, #976, #980 and #1035 (all closed), plus the open #1315 (the "Uzgodniony" wording).
   - **#1074–#1077:** ticked #1217–#1220 and added #1365, #1366 and #1367.
   - Each epic got a close-out line that names what is left.
6. #1347 (browser-smoke on slot runners) was fixed. Every `browser-smoke` job on a `cezar-ws-*` slot since 2026-12-08 21:39Z passed its "Install agent-browser" step. Run 48357663687 (PR #1333, after #1337/#1353 merged) passed all steps on ws-5. The last slot failure, 48175188370, failed at "Start the ephemeral app", which is the port and `/tmp` issue that #1353 fixed. I commented with the evidence and closed #1347.
7. Added one changelog file per spec (`2026-12-09-issue-1360-epic-close-out.md`) and this log. The spec bodies are unchanged.

## Decisions

- **No spec status change.** All five specs stay `Implemented`. The gaps found are tests and one operator command, and none reopens a requirement.
- **One issue for the two E39 test gaps.** Both are assertions missing from `account_links` security tests that one PR edits. They are filed together so one integration run covers both.
- **Kept as accepted limits** (recorded in the changelog files): the unit-only coverage of the "off" states (WP-AC-11, TEST-OE02).

## Files changed

- `.ai/specs/changelog/{2026-11-28-vereino-parent-lifts,2026-12-02-vereino-volunteer-duty-sign-up,2026-12-02-vereino-open-tournaments-external-sign-up,2026-12-02-vereino-web-push-notifications,2026-12-02-vereino-guardian-account-across-clubs}/2026-12-09-issue-1360-epic-close-out.md`
- `.ai/runs/2026-12-09-issue-1360-epic-close-out.md`

## Commands and results

- `yarn verify`: all 27 steps passed (exit 0).
- `yarn guard`: no blocking findings.
- Docs only: no integration test was run (no code or test changed).

## Waiting on the owner (not issues)

- Lawyer batch: Q-LF04 (E32), Q-VD04 (E36), Q-OE11 (E37), Q-WP08 (E38), Q-GA02 (E39). Each blocks production enablement only.
- E38: the owner's staging check of push on a real Android phone.
- E37: an optional override of the defaults applied to Q-OE02…Q-OE05, Q-OE08, Q-OE09 and Q-OE12…Q-OE14.
- E32: the write-up of the parent interview of 2026-11-28 (owner action on #918).

## Next steps

The agents build #1365, #1366 and #1367. #1315 is already queued.
