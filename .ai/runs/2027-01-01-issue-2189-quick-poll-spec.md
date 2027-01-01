# Run: spec for a quick poll in a thread (#2189)

- **Trigger:** cezar `vereino-issue` run (task `b343552d`): issue #2189 labelled `cezar`; skill `om-auto-fix-issue`, feature route → `om-auto-write-spec` (spec only).
- **Issue:** https://github.com/wladku/Vereino/issues/2189 — the owner's comment of 2027-01-01 approves the spec work only; the Ask First items (tables with a migration, routes, a notification type) are decided after the owner reads the spec.
- **Branch:** `docs/issue-2189-quick-poll-in-thread`.
- **Spec:** `.ai/specs/2027-01-01-vereino-quick-poll-in-thread.md` (Draft).

## Goal

Write the spec the issue asks for: a poll attached to a message of a thread, answered in one tap, counts for everyone addressed, names for staff; settle the issue's list (who creates, choice kinds, closing, visibility, personal link, notices, export/erasure/retention, isolation, never attendance); Open Questions with recommended answers; Ask First items named; phone mockups; `yarn spec-questions:check` green.

## Steps

1. Duplicate guard: no other queued or running run for #2189. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming run, worktree and branch); renamed the branch.
2. Context: a read-only sub-agent mapped the `communication` module (threads, `POSTING_KINDS`, delivery counts, announcement template, share text, export, club tables, isolation inventory), the declaration personal link (`activities_declaration_tokens`, `TokenLinkService`, `/club/d/[token]`), R15 (`showCalledUpChildren` in `club_core_club_settings`), retention rows R9/R10 and the brief's D09, N03, D21, A01, A07. Read the template and the match call-up spec as the style reference.
3. Wrote the spec with the template's sections, three phases (app poll with retention; personal link; closing notice and name setting), twelve test ids and Open Questions Q-QP01–Q-QP12 (after the review) plus lawyer item L-QP01, each with a recommended answer.
4. Mockups: three static HTML files in `.ai/specs/assets/vereino-quick-poll-in-thread/` in the new app style palette (awaiting yellow only on an unanswered poll), rendered to PNG with Playwright Chromium; counts checked for consistency across screens.
5. Fresh-context review of the spec by a sub-agent: 2 critical, 4 high, 5 medium, 2 low findings, all applied — reply polls use `communication.reply`; poll staff = `isThreadStaff` + the poll author (not the deliveries rule); read rule `visibleHeader`; addressed = thread participants, not dispatch rows; share text per `messageId`; 403 in-club vs 404 for unknown or club B ids; case closes polls; link answers re-check the read rule; name purge moved to phase 1; erasure `hasHistory` false; phase 3 `addressed` shows adults only; Q-QP12 on splitting phase 3.

## Decisions

- Spec only, no code: the owner's comment on #2189 limits the approval to the spec.
- Open Questions stay open with recommended answers (the issue's acceptance criteria) rather than an autonomous "resolved assumptions" section; the PR stays a ready docs PR because nothing is built from it until the owner answers.
- The poll lives in `communication` (part of a message); answers per person; names staff-only by default; automatic close computed on read (the daily job only purges names).

## Files

- `.ai/specs/2027-01-01-vereino-quick-poll-in-thread.md`
- `.ai/specs/changelog/2027-01-01-vereino-quick-poll-in-thread/2027-01-01-initial-draft.md`
- `.ai/specs/assets/vereino-quick-poll-in-thread/mockup-0{1,2,3}-*.{html,png}`
- this run log

## Commands and results

- `yarn spec-questions:check` — first failed: `Q-QP04: Blocking? must be …, not "Władek Kuć"` (an escaped `\|` inside a cell splits the row); replaced `\|` with "or"; then "Spec Open Questions are valid".
- `yarn spec-changelogs:check`, `yarn format:check`, `yarn glossary:check`, `yarn secrets:check` — pass.
- `yarn verify` — see the PR body for the result.

## Open problems / next steps

- The owner answers Q-QP01–Q-QP11 (Ask First Q-QP01–Q-QP04); then the spec moves to `Ready for implementation` and phase stories are filed.
