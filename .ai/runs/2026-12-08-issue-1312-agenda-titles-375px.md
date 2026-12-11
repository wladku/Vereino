# Run: #1312 — "All clubs" agenda cuts titles at 375 px

- **Trigger:** cezar task `077c87d4` (workflow `vereino-issue`, skill `om-auto-fix-issue`), issue labelled `cezar`.
- **Issue / spec:** #1312; `.ai/specs/implemented/2026-12-02-vereino-guardian-account-across-clubs.md` (J-GA04, `/club/all`; no spec change).
- **Branch:** `fix/issue-1312-agenda-titles-truncated-375px`.

## Steps

1. Duplicate guard: no other queued or running run for #1312. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Root cause, `account_links/components/club/AllClubsPage.tsx` (agenda row): time (48 px), club chip (up to 160 px), title column and, for a cancelled session, the `StatusTag` as a fourth flex item share one line; the title had `truncate`, so at 375 px it got about 60 px ("Tre…").
3. Fix (layout classes only): the title wraps (`break-words`) instead of truncating, the cancelled tag moves into the title column under the title, and the agenda's club chip is at most 6 rem on phones (`max-w-24 sm:max-w-40`, new `narrow` prop; the "To do" list keeps 10 rem, out of scope). The title got `data-testid="all-clubs-agenda-title"`.
4. TEST-GA08 extended: club A gets a cancelled training with a long name; in both locales at 375 px every agenda title has `scrollWidth <= clientWidth`, the cancelled title is struck through and its row shows the "Cancelled" tag; the agenda now counts 3 rows.

## Decisions

- Chip narrowing only in the agenda, through a prop: the issue keeps the "To do" list out of scope.
- Wrap instead of `line-clamp-2`: a clamp would cut long titles again; the issue allows wrapping.

## Commands and results

- `yarn generate` ok; `yarn typecheck` ok.
- The first `yarn test:integration:vereino --filter TEST-GA08` was stopped during start-up: this run's own `yarn generate` had written `packages/app/.env` with `AUTH_SECRET` (lesson `local-env-auth-secret-breaks-token-hash-lookups`); rerun with an exported `AUTH_TOKEN_SECRET`: `1 passed (2.1m)`.
- `yarn verify` first failed at `typecheck:qa` (`TS2345` on `textContent()` being `string | null` as an assertion message in TEST-GA08); fixed with `?? ''`, then a full `yarn verify`: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None. `needs-qa`: the change is member UI (phone width).
