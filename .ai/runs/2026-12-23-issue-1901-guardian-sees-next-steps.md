# Run: a guardian sees what comes next right after setting the password (#1901)

- **Trigger:** cezar `vereino-issue` run `e84ac842-46d6-4062-88e9-5175b2752e37`, issue #1901 labelled `cezar` (owner approval 2026-12-22 on the issue).
- **Issue / epic:** #1901, E53 (#1756); source: synthetic walkthrough finding M1 (`.ai/analysis/synthetic-walkthroughs/2026-12-22-onboarding-e53-e54-session-001/report.md`).
- **Branch:** `feat/issue-1901-guardian-sees-next-steps`
- **Skill:** `om-auto-fix-issue` with the repo-local override.

## Goal

Walk the guardian's path at 375 px — invitation e-mail or the coach's link/QR code → set the password → first screen — and make the smallest change so that first screen shows each child's next session (date, time, place) with a link to the calendar, or one sentence that nothing is planned yet. No migration, route, module, dependency or data-access change.

## Walk of the current path (before the change)

Read from the code, then walked by the new integration test `ISSUE-1901` in a real browser (screenshots attached to the PR):

1. `/club/i/[token]` (the coach's link; the QR code opens the same URL) → **Set your password** → `POST /api/people/invitations/{token}/start` → the platform's `/reset/{token}`. The invitation e-mail links straight to the same `/reset/{token}`.
2. The platform's reset confirmation answers `redirect: /login?tenant=…`; the guardian signs in once with the new password. That sign-in is the platform's (no session comes from a reset link); changing it would be an auth change outside this issue's scope.
3. Sign-in answers `/backend`, which sends a member to `MEMBER_HOME` `/club` (Today) — no other screen in between.
4. Today's Calendar tile ("Open the calendar" in its header) read the two weeks ahead but, with nothing today or tomorrow, said only "No sessions today or tomorrow. Next session: {weekday} {time} {section}" — no place, no child, no date beyond a week, and no link to the session; with nothing in the two weeks it said "No classes today or tomorrow.", which does not say that nothing is planned. A child with nothing soon whose sibling had a session tomorrow got no next session at all.

## Change

- `activities/lib/club-today.ts` — `splitTodaySessions` now returns `next` as a list: for every concerned person (each ward of a guardian, or the member) without a non-cancelled session today or tomorrow, their first planned session after tomorrow, once per session. Unit tests cover one child, two children, a shared session, a sibling with a session tomorrow, a cancelled session soon and a person-less entry.
- `activities/widgets/injection/club-today/widget.client.tsx` — the Calendar tile renders a **Next session** block (`club-today-next`) under the day's list or the empty sentence: per row the date (weekday, day, month), time range, the child's name and activity, group · section and the place, linking to the session page. With nothing in the two weeks read, the sentence is "Nothing is planned for the next two weeks yet."
- i18n: `activities.club.today.nextSession`, `activities.club.today.nothingPlanned` (en, pl); the unused `activities.club.today.emptyNext` and its glossary allow-list entry are removed. The Polish texts avoid "zajęcia" (glossary rule).
- Tests: new `packages/app/.ai/qa/tests/people/ISSUE-1901-guardian-first-screen.spec.ts`; `E06-S16-today-declarations.spec.ts` asserts the new next-session row instead of the old sentence.

## Decisions

- The sign-in after the password page stays: a session straight from the reset link would change the platform's auth flow (Ask First). "Without a detour" is checked as: password page → sign-in → `/club`, nothing else.
- The rule lives in the existing pure function and widget; no new route or read (the tile already reads two weeks for the declarations waiting).

## Commands and results

- `yarn typecheck` — pass.
- `npx jest src/modules/activities/lib/__tests__/club-today.test.ts` — 15 passed.
- `yarn test:integration:vereino --filter ISSUE-1901` — 1 passed (2.0m); screenshots of every step (link and e-mail paths, en/pl, light/dark at 375 px) attached to the PR.
- `yarn test:integration:vereino --filter E06-S16` — 1 passed (1.9m).
- `yarn verify` — all 28 steps passed (lint shows one pre-existing warning in `packages/ui/src/member/error-summary-model.ts`, not touched here).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- The real check from the walkthrough report stays: a moderated first sign-in with three guardians of the first club on staging.

## Follow-up run (2026-12-23, om-auto-fix-pr on PR #1918)

Trigger: the PR conflicted with `main` after #1907 (#1916) changed the same Today card. Worked on a detached HEAD at `origin/feat/issue-1901-guardian-sees-next-steps`, merged `main` in, no history rewrite.

- Merge conflict in `club-today/widget.client.tsx`: kept this PR's wrapped session list and took #1907's `sessionGroupLine` for the card's grey line.
- Semantic follow-on: the new next-session row used the old `group · section` line, which repeats the group when the activity name names it (#1907's rule). It now uses `sessionGroupLine` for the group and keeps the section (that row has no `SessionCardFacts` dot).
- `ISSUE-1901` failed once locally and passed on retry: the shared Żaki session concerns both children and the row lists them in the calendar read's order, which is not fixed ("Kuba, Hania" or "Hania, Kuba"); the assertion `Kuba · Trening Żaków` held only for one order. It now checks both names and the title on that row, whatever the order.
- Results: `yarn typecheck` pass; eslint on the changed files clean; `jest club-today.test.ts session-title.test.ts` 24 passed; `yarn test:integration:vereino --filter E06-S16` 1 passed (2.0m); `--filter ISSUE-1901` 1 flaky before the test fix (`expect(locator).toContainText` on "Kuba, Hania · Trening Żaków"), after the fix 1 passed (1.8m) on the first attempt.
