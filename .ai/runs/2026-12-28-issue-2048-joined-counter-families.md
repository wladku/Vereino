# Run: issue #2048 — the joined counter says how many families have an account (P26)

- **Trigger:** cezar `vereino-issue` run `0df17267-3da0-4c7d-9852-759037400a68`, issue labelled `cezar` (2026-12-28).
- **Issue:** #2048 (gap analysis round 3, P26; owner decision 2026-12-27: approved, catalogue text only).
- **Branch:** `fix/issue-2048-joined-counter-families`.

## Goal

The families counter read "{joined} of {families} joined" (summary card, dashboard widget) and
"· {joined} of {families} joined" (club group page). Walkthrough finding B2 predicts coaches read it as who is coming to
training. Reword it to say how many families have an account, in English and Polish.

## Steps

1. Duplicate guard: no earlier queued/running run for #2048. Start time (2026-12-28 09:00 Europe/Warsaw) had passed.
2. Claimed the issue (assignee, `in-progress`, 🤖 comment).
3. Changed the catalogue texts only:
   - `people.invitations.summary.joinedOf`: "{joined} of {families} families have an account" / "Rodziny z kontem: {joined} z {families}";
   - `groups.club.familiesJoined`: "· {joined} of {families} families have an account" / "· rodziny z kontem: {joined} z {families}";
   - the card and widget title (`people.invitations.summary.title`, `people.dashboard.widgets.familiesJoined.title`):
     "Families with an account" / "Rodziny z kontem", the widget description and the status label
     `people.invitations.summary.joinedLabel`: "Have an account" / "Mają konto" — so no text on the same card still reads
     "joined" (done-when: no screen text reads as attendance at training).
4. Kept the bulk invitation texts ("Already joined", "has joined"): they sit inside the invitation flow, where joining
   clearly means the account, and the issue limits the slice to the counter.

## Decisions

- Keys unchanged (catalogue text only); TEST-FI06 reads the texts through `uiText`, so no test literal changes.
- Polish avoids a counted noun ("Rodziny z kontem: 1 z 6"): the catalogues have no plural forms, and "z 1 rodzin" would be wrong for one family. A first draft "Konto ma {joined} z {families} rodzin" was replaced for that reason.

## Commands and results

- `yarn test:integration:vereino --filter TEST-FI06` — 2 passed (2.8m). (A first run was stopped before tests because it had built before the Polish rewording.)
- `yarn verify` — all 28 steps passed.
- `yarn guard` — no blocking findings.

## Files changed

- `packages/app/src/modules/people/i18n/{en,pl}.json`, `packages/app/src/modules/groups/i18n/{en,pl}.json`, this log.

## Open problems / next steps

- None. Walkthrough finding B2 stays a hypothesis; the real check is the one in the walkthrough report.
