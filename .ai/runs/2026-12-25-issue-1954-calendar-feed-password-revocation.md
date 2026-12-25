# Run log — #1954 calendar feeds end with the holder's password

- **Goal / trigger:** cezar run (`vereino-issue`, label `cezar` added 2026-12-25) of `om-auto-fix-issue` for #1954
  (security report since 2026-12-06, A07): a personal calendar feed survived a password change and reset.
- **Owner decision (issue comment, 2026-12-25):** revoke the feeds on a password change, reset or "sign out
  everywhere"; say so on the feed and password screens; record the rule in the spec; other people's feeds of the same
  child untouched; tests for change, reset, sign out everywhere and an ordinary sign-out; stop if a migration is needed.
- **Spec:** `.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md` (REQ-CF09, AC-CF09, TEST-CF12; changelog file
  `2026-12-25-issue-1954-feeds-end-with-the-password.md`).
- **Branch:** `fix/issue-1954-calendar-feed-session-revocation`.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1954. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Traced every path that ends all of a user's sessions: `auth.users.update` with a password (own change on
   `PUT /api/auth/profile`, staff-set password; emits `auth.password.changed`), `authService.confirmPasswordReset`
   (emits `auth.password.reset.completed`), `account_links.password.copy` (direct `nativeUpdate`, no event), and the
   non-password ones (2FA reset, role change, session policy) that the owner did not name. Vereino has **no "sign out
   everywhere" action** (no route, no UI text): the spec binds the rule to it once one is built.
3. Implemented: `revokeCalendarFeedsOfUserIn` (`activities/data/queries.ts`, sets `deleted_at` like the revoke command;
   no migration), `activities/services/calendar-feed-revocation.ts`, three persistent subscribers
   (`auth.password.changed`, `auth.password.reset.completed`, new `account_links.password.copied`), the new event in
   `account_links/events.ts` emitted after a `copied` outcome in `account_links/services/password-sync.ts`.
4. UI: `activities.calendarFeed.passwordNote` in the feed section (off and on states) and
   `people.club.password.calendarNote` on `/club/profile/password` (en, pl); assertions added to TEST-CF09 and ISSUE-876.
5. Docs: spec REQ-CF09 and rows, BACKWARD_COMPATIBILITY.md additive event entry, lesson
   `test-password-reset-also-revokes-calendar-feeds`.

## Decisions

- **Staff-set password revokes too:** the platform ends all sessions then as well; one rule "the feed ends with the
  password" is simpler and safer than distinguishing who set it.
- **Linked clubs:** the own change is copied into linked club accounts (and ends their sessions), so the feeds there end
  too, through a new additive event rather than a cross-module call. A reset is not copied, so it ends feeds in its own
  club only — exactly as sessions.
- **Subscribers, not route code:** covers every path that emits the platform events; persistent subscribers run inline
  right after the change and the worker retries a failed run.
- **"Sign out everywhere":** not built here (new capability, no spec); recorded in REQ-CF09 and in the PR.

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — exit 0.
- `typecheck:qa`, `glossary:check`, `qa-texts:check`, `di-commands:check`, `spec-changelogs:check`, `contracts:check`,
  `lessons:check` — 0 problems.
- `yarn test:integration:vereino --filter TEST-CF12` — `1 passed (3.4m)` (first run).
- `yarn test:integration:vereino --filter TEST-CF09` — `3 passed (4.9m)` (new note assertion in pl and en).
- `yarn test:integration:vereino --filter ISSUE-876` — `1 passed (3.1m)` (new note assertion in both locales).
- `yarn guard` — no blocking findings.
- `yarn verify` — first run: generate … lint passed, then `format:check` failed verbatim:
  `format:check: packages/app/.ai/qa/tests/people/ISSUE-876-member-password-page.spec.ts is not formatted (run yarn format)`.
  Fixed with `yarn format` (one line wrapped, committed separately), then `yarn verify --from format:check` —
  `[verify] all 21 step(s) passed`.

## Open problems / next steps

- "Sign out everywhere" does not exist; when it is built it must revoke feeds (REQ-CF09). The issue's related ask (one
  revocation rule for every long-lived personal link: push subscriptions, rental and order links) stays open in the
  security report.
