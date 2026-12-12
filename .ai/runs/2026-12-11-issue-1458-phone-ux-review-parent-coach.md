# Run: phone UX review at 375 px of the parent and coach screens (#1458)

- **Trigger**: cezar run `4ce7c5da-633e-4df7-829d-ecb9a9283850`, `om-auto-fix-issue` on issue #1458 (label `cezar`).
- **Branch**: `docs/issue-1458-phone-ux-review` (this log only; the issue asked for no code changes).
- **Spec**: none (review issue).

## Goal

Walk the parent (guardian) and coach flows at 375 px in Polish on the fictional example club, as the review behind
#1447–#1449 was done, and file at most 8 small, buildable issues through `om-prepare-issue`; `cezar` only on `risk-low`
issues without migration, new dependency or new route. Skip what #1331, #1438 and #1447–#1449 already cover.

## Steps

1. Duplicate guard: no other queued or running run for #1458. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. The run rules forbid the owner's sandbox, so the review ran on the Testcontainers app
   (`yarn test:integration:vereino --filter ISSUE-1458`) with the pilot seed (`club_core seed-pilot`, profile
   `docs/ops/pilot-club.example.json`: "Orły Testowo", groups Żaki and Orliki, test coach and test parent with two
   children, fees, threads, outlines). The profile was changed so both groups also train on Fridays and weekends, so
   "today" had sessions. The club page was published with sign-up open; two absence notices were created through the API.
3. An exploratory Playwright spec (not committed, deleted after the run) visited 31 screens: public login, club page,
   section page, sign-up form (empty submit); parent Today, calendar, child page, new and existing absence notice,
   payments, messages, a thread, session, profile, groups; coach Today, calendar, today's session and its attendance list,
   a later session, the parent's notice, messages, new message, a thread, coach payments, cash handovers, groups, a group,
   applications. Each screen: full-page screenshots light and dark, axe (platform baseline), overflow at 375 px, raw
   i18n keys, common English words, and a rough target-size list. Run: `1 passed (5.4m)`.
4. Automatic checks found no axe finding, no sideways scroll, no raw key and no English text on any screen. The rough
   target list flagged bare inputs and radios whose labels are the real targets (not findings), and the 24 px calendar
   entry links (a finding, in #1465).
5. Read every screenshot. Findings not filed: required-field markers on the public sign-up form (#1331), the disabled
   "back from today" on a notice (#1438), the public sign-up button (#1447); the native date and time inputs show
   `mm/dd/yyyy` and `09:00 PM` because headless Chromium ignores the page locale (a phone shows its own format); the
   disabled "Zgłoś nieobecność" on a started session already sits under a "Deklaracje zamknięte" badge; a coach may edit
   and withdraw a parent's notice by design (absence notices spec, coach row); `/club/cash` is the treasurer's page and
   no coach link leads there.
6. Uploaded 11 screenshots to the evidence branch `qa-evidence-issue-1458` (tracker operation attach-image-evidence) and
   filed six issues after a duplicate search (issues and open PRs, none matching):
   - #1464 coach attendance list: one compact row per child, one-row sticky bar — `risk-low`, `cezar`;
   - #1465 session title shows the group twice, 24 px calendar tap target — bug, `risk-low`, `cezar`;
   - #1466 payments: month names instead of "2026-12", one date and money format, one overdue badge — `risk-low`, `cezar`;
   - #1467 ward switcher on one row, one child filter on Messages — `risk-medium` (shared member shell), no `cezar`;
   - #1468 profile jump list; no own consents or red medical status up front for a non-training guardian —
     `risk-medium`, blocking owner question, no `cezar`;
   - #1469 coach session page: "Prowadzenie" first, absent children named — `risk-low`, `cezar`.

## Decisions

- Test environment instead of the sandbox: run rules (owner's sandbox is off limits).
- Six issues, not eight: the other candidates were covered by open issues or were not real problems (step 5).
- #1467 and #1468 left without `cezar`: the shared shell touches every `/club` page; #1468 changes how consents are
  offered to adults and needs the owner's answer.

## Files changed

- `.ai/runs/2026-12-11-issue-1458-phone-ux-review-parent-coach.md` — this log.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1458` (exploratory spec, build included): `1 passed (5.4m)`.
- Screenshots and `problems.json` are in the run's cezar artifacts (`review/`); the filed ones on `qa-evidence-issue-1458`.

## Open problems / next steps

- The owner answers the blocking question on #1468 and decides whether #1467 and #1468 get `cezar`.
- Dark-mode screenshots were captured but showed nothing axe flagged; no dark-only issue was filed.
