# Run: phone UX review round 3 — coach, guardian and coordinator paths (#1903)

- **Trigger**: cezar run `6ec78420-e2d2-41a0-9cfc-d9dc4427561a`, `om-auto-fix-issue` on issue #1903 (owner approval
  2026-12-22, decision session). Follows #1210 and #1458.
- **Branch**: `docs/issue-1903-phone-ux-review-round-3` (this log and one upstream draft; the issue asked for no code
  changes).
- **Spec**: none (review issue).

## Goal

Walk the merged `main` on a fictional "KS Victoria" at 375 and 360 px, in Polish and English, light and dark, along the
main coach, guardian and coordinator paths, with realistic long names; check overflow, 44 px targets, focus and
headings, buttons that unlock too early, empty and error states, unclear or untranslated text and console errors; file
each reproducible defect without an open issue or PR as its own small `quality` issue (at most 10).

## Steps

1. Duplicate guard: no other queued or running run for #1903. Claimed the issue (assignee, `in-progress`, 🤖 comment);
   renamed the task branch.
2. The run rules forbid the owners' and family sandboxes and staging, so the walk ran on the Testcontainers app
   (`yarn test:integration:vereino --filter ISSUE-1903`) with an exploratory Playwright spec (not committed, deleted
   after the run). It made a club with `club_core create-club` and seeded it with `club_core seed-pilot` and a profile
   with long names: club "KS Victoria Częstochowa-Północ 1926", place "Stadion Miejski im. Kazimierza Górskiego —
   boisko boczne nr 2 ze sztuczną nawierzchnią" (address of 75 characters), section "Piłka nożna dzieci i młodzieży —
   Akademia Victoria", groups "Żaki Starsze — rocznik 2018/2019 (grupa popołudniowa)" and "Orliki Młodsze — rocznik
   2016/2017 (grupa rozszerzona)", opponent "Uczniowski Klub Sportowy Błękitni Szczebrzeszyn-Zamość Południe"; then
   renamed the test parent to "Małgorzata Aleksandra Brzęczyszczykiewicz-Wierzbołowska" (and the children's surname),
   the coach to "Konstanty-Bartłomiej Szczepankiewicz-Przybyszewski", and added a section coordinator
   "Krystyna-Weronika Koordynatorska-Wielkopolska". Both groups train today, so Today and the attendance list had data.
3. Each screen was opened in four combinations: pl 375 px light, pl 375 px dark, en 360 px light, en 360 px dark.
   Automatic checks per combination: horizontal overflow (with the elements that stick out), interactive elements under
   44 px, the visible `h1`–`h3`, raw i18n keys, Polish UI words in English and English words in Polish, four `Tab`
   presses with the focus style, failed `/api/` responses and console errors; forms got an empty submit.
4. Run 1 (`1 passed (14.5m)`) showed that a signed-in member page follows the person's preferred language, not the
   locale cookie, so its "en" shots were Polish. Run 2 (`--no-build`, `1 passed (8.3m)`) set each persona's
   `preferredLocale` through `PUT /api/people/persons` before the English combinations; it also fixed the empty-submit
   probe, which had picked the header's "Sign out" submit button.
5. Read the screenshots and the check output, read the code behind each candidate, searched open issues and PRs, then
   uploaded 11 screenshots to `qa-evidence-issue-1903` and filed five issues.

### Screens walked (56 screens × 4 combinations = 224 views)

- **Guardian (19)**: first sign-in (`/club/i/{token}`, `/reset/{token}`), Today, child page, calendar, next session,
  today's session, match with confirmation ("declarations"), away match with lifts, cancelled session, absence notices
  list, new absence notice (+ empty submit), payments (charges), profile (calendar feed, consents, language), messages,
  a thread, club documents; not-found session and not-your-ward.
- **Coach (25)**: Today, calendar, today's session, attendance list today, unsettled attendance list, next session,
  cancelling a session (sheet opened, not confirmed), match, attendance overview, groups, group page, invitations,
  outlines, a seeded outline, new outline (+ empty submit), outline library, exercise library, absence notices list,
  messages, a thread, new message, coach payments, profile; not-found thread and outline.
- **Coordinator (12)**: Today, groups, group page, calendar, session, session edit (+ submit), attendance overview,
  a group's attendance, absence notices list, messages, new message; not-found group.

## Findings

Automatic checks: **no horizontal overflow** on any view at 375 or 360 px (the long names wrap everywhere), no raw i18n
key, no mixed language once the profile language was set, and every focused element showed a focus style (inputs
show it on their wrapper, `focus-within:shadow-focus`). Axe was not run in this walk (#1458 found nothing on the same
pages).

Filed (`quality`, no migration, route or dependency in any of them; no `cezar` label, #1903 did not ask for it):

| Issue | Defect | Persona | Evidence |
|---|---|---|---|
| #1907 | Today: the coach's session line repeats the group ("Trening: Żaki … · Żaki …"; `club-today/widget.client.tsx:211` misses #1465's `sessionTitle`), and the member card names the group twice and the section three times | coach, guardian | ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1903/issue-1903/coach-today-pl-375-light.png) |
| #1908 | A coordinator's session page fires `GET /api/lifts/occurrences/{id}` → 404 and a console error while lifts are on (the widget only skips the call while lifts are off; AGENTS.md spot-widget rule) | coordinator | network log; ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1903/issue-1903/coordinator-session-next-pl-375-light.png) |
| #1909 | A cancelled session still shows the child as "Expected", the "Report absences only" chip and the lifts invitation | guardian | ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1903/issue-1903/guardian-session-cancelled-en-360-light.png) |
| #1910 | Not-found states of `/club` pages (session, outline, thread, group, ward) have no heading and three different looks | all | ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1903/issue-1903/coach-err-thread-pl-375-light.png) |
| #1911 | Training outlines: the selected view filter has the same filled style as "New outline" (identical in dark mode) | coach | ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1903/issue-1903/coach-outlines-en-360-dark.png) |

Platform finding (not a Vereino issue): the guardian's first sign-in lands on the platform page `/reset/{token}`, which
has no heading (`CardTitle` is a `div`), a 16 × 16 px password reveal toggle and a 36 px submit button; verified on
upstream `main` `bbf58aaf99` and drafted in
[`.ai/upstream/2026-12-22-reset-password-page-phone-heading-and-toggle.md`](../upstream/2026-12-22-reset-password-page-phone-heading-and-toggle.md)
(status `draft`; the owner approves filing).

Seen and not filed:

- Required-field markers and the error summary missing on the new outline form and the cancel-session reason: covered
  by #1331 (required fields across the app).
- Group page and invitations (`ClubGroupPage`, `ClubInvitationsPage`): changed by open PR #1865, out of scope. "My
  units": open PR #1882. `/club/fixtures`: open PR #1862.
- `/club/absence-notices` without a group says "You cannot see the absences of this group" (staff) or "Access denied"
  (guardian); no link in the app leads there without a group, so it is not reachable by a user.
- The disabled "Report an absence" under "Declarations closed" on a started session (by design, noted in #1458).
- Native date/time and file inputs show `mm/dd/yyyy`, `05:00 PM` and "Choose File" because headless Chromium ignores
  the page locale; a phone shows its own format.
- Inline name links in "Absent: Amelia Dudek, Filip Marciniak" on the session page are 17 px high; inline links in a
  sentence are exempt from WCAG 2.5.8.
- Coordinator Today shows "Needs a new time: 17" because both seeded groups train at the same time on one pitch
  (test data, not a defect).

## Larger ideas (not filed)

- **Cancelling a past session**: the coach's unsettled attendance list (a session three days ago) still offers
  "Cancel session" with the hint "The session will not take place. Everyone it concerns is notified." The command
  allows cancelling a planned session after it ended (only restoring checks the end). Whether a past session should be
  cancellable (to settle a session that did not happen) and what the hint and the notification should say then is an
  owner decision. ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1903/issue-1903/coach-attendance-unsettled-en-360-light.png)
- **First sign-in continuity**: the club-branded invitation page hands over to the unbranded platform reset page (no
  club name, no heading); a club frame around `/reset/{token}` for invited users would make the step feel part of the
  club (partly related to #1901, "what comes next after setting the password").
- **Coordinator Today counters** ("Needing a coach", "Needs a new time", "Unsettled") are plain numbers; making each a
  link to the calendar filtered that way would save two taps.
- **Session cards with long names** stay long even after #1907 (place name and address take four lines); a compact
  card that shows the place only on the session page could be considered with the members' feedback.
- **Profile page** is about 5,900 px high at 375 px for a guardian with two children; #1468 added the jump list,
  collapsing the per-child consents by default would shorten it further.

## Decisions

- Testcontainers app instead of a sandbox or staging: run rules (sandboxes are off limits).
- Profile language instead of the locale cookie for the English pass: member pages follow `preferredLocale`.
- Five issues, not ten: the other candidates were covered (#1331, open PRs), by design, browser artefacts or owner
  decisions (listed above).
- No `cezar` label on the filed issues: #1903 did not ask for it; the owner decides.

## Files changed

- `.ai/runs/2026-12-22-issue-1903-phone-ux-review-round-3.md` — this log.
- `.ai/upstream/2026-12-22-reset-password-page-phone-heading-and-toggle.md` — upstream draft (platform reset page).

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1903` (exploratory spec, build included): `1 passed (14.5m)`.
- `yarn test:integration:vereino --filter ISSUE-1903 --no-build` (profile language for English): `1 passed (8.3m)`.
- Screenshots and `problems.json` of run 2 are in the run's cezar artifacts (`review/`); the filed ones are on the
  evidence branch `qa-evidence-issue-1903`.
- `yarn verify` on this branch: `all 28 step(s) passed`; `yarn guard`: no blocking findings.

## Open problems / next steps

- The owner decides on the `cezar` label for #1907–#1911, on filing the upstream draft, and on cancelling past
  sessions (larger ideas).
