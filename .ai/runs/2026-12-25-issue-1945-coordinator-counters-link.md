# Run: #1945 — the coordinator's counters on Today link to the filtered calendar

- **Trigger:** cezar run `a9ef7da4-fec0-4f4c-bf9d-1b34e38d235e` (workflow `vereino-issue`, label `cezar` on #1945), skill `om-auto-fix-issue`.
- **Issue:** #1945 (from the phone UX review round 3, #1903). Owner approval recorded in the issue body (2026-12-25).
- **Branch:** `feat/issue-1945-coordinator-counters-link`.
- **Spec:** `.ai/specs/implemented/2026-11-14-vereino-parity-groups-and-activities.md` (phase 8, M-02); changelog file
  `2026-12-25-issue-1945-today-counts-link.md`.

## Findings

- The three counts of the "Section sessions" tile (`club-today` widget, `SectionCount`) were already wrapped in a link
  to `/club/calendar?as=coordinator&view=…` since #273, but the row looked like plain text (no colour, no chevron), so
  the UX review read them as plain numbers. Zero also linked, into an empty list.
- The count (`useSectionCount`, `pageSize=1`) and the calendar view read the same `sectionSessionsUrl`, so the number
  and the list already agree; no filter or route change was needed.

## Steps and decisions

1. `sectionCountHref(view, count)` in `activities/lib/coordinator-sessions.ts`: the view's calendar URL only for a
   count above zero, `null` otherwise (zero, loading, failed read). Unit-tested (100 % coverage kept).
2. `SectionCount` renders a link only when `sectionCountHref` gives one: number in `text-primary` with a
   `ChevronRight`, `min-h-11` (44 px), `aria-label` "{view}: {count}. Show these sessions" (label first, so the visible
   text stays in the name, WCAG 2.5.3) — replaced after the first local run, see below. Otherwise a plain row with the same layout (`aria-busy` while loading).
3. i18n key `activities.club.section.countLinkHint` in `en.json` and `pl.json`.
4. TEST-A16 extended: the "Needing a coach" link's accessible name (view, count and hint) and ≥ 44 px height, "Unsettled" (0) has no link,
   "Needs a new time" (1) has one, and after the click the view lists exactly one session, matching the count.

## Files changed

- `packages/app/src/modules/activities/lib/coordinator-sessions.ts`, `lib/__tests__/coordinator-sessions.test.ts`
- `packages/app/src/modules/activities/widgets/injection/club-today/widget.client.tsx`
- `packages/app/src/modules/activities/i18n/en.json`, `i18n/pl.json`
- `packages/app/.ai/qa/tests/activities/TEST-A16-coordinator-sessions-phone.spec.ts`
- `.ai/specs/changelog/2026-11-14-vereino-parity-groups-and-activities/2026-12-25-issue-1945-today-counts-link.md`

## Commands and results

- `yarn workspace @vereino/app jest src/modules/activities/lib/__tests__/coordinator-sessions.test.ts` — 8 passed.
- `yarn typecheck` — passed (after `yarn generate` in the fresh worktree).
- `yarn test:integration:vereino --filter TEST-A16`, first run — failed at `expect(violations).toEqual({})`:
  axe `label-content-name-mismatch` (serious, 2 nodes). The `aria-label` "{view}: {count}. Show these sessions" did not
  contain the link's visible text as axe reads it (the label and the number sit in adjacent spans). Fix: no
  `aria-label`; the link is named by its content plus an `sr-only` hint `activities.club.section.countLinkHint`
  ("Show these sessions" / "Pokaż te terminy"; the glossary retires "zajęcia").
- `yarn test:integration:vereino --filter TEST-A16`, second run — 1 passed (2.7 min).
- Lesson added: `.ai/lessons/link-name-from-content-not-aria-label.md`.
- `yarn verify` — first run failed at `glossary:check`: `"activities.club.section.countLinkHint" uses the retired term
  /zaję(?:cia|…)/ ("Pokaż te zajęcia"); write "termin"`. Fixed to "Pokaż te terminy"; `yarn verify --from
  glossary:check` passed, then one full `yarn verify`: all 28 steps passed.
- `yarn guard` — no blocking findings.
- `yarn test:integration:vereino --filter TEST-A16`, third run after the Polish wording change — failed in setup:
  `Error: listen EADDRINUSE: address already in use :::5490` (a `next-server` of another run held the port), then
  `Failed to obtain auth token (status 401)` at line 46. Not this change; the port was free 30 s later.
- Fourth run — 1 passed (3.9 min).

## Open problems and next steps

- No screenshots attached; TEST-A16 covers the tile at 375 px in en and pl, light and dark, with axe.
- Next: review (`om-auto-review-pr`), merge train.

## Second run: PR #1964 after `merge-train-failed` (om-auto-fix-pr, cezar task 345fe3ce)

- Trigger: the train's CI run 51758255918 failed `integration (shard 3/12)`. Log: `67 passed (50.0m)`, `2 did not run`,
  `Timed out waiting 3000s for the test suite to run`. The shard hit the 50-minute Playwright budget
  (`PW_GLOBAL_TIMEOUT_MINUTES`); no test failed on an assertion. Every test ran about twice as slowly as on main's
  last green shard 3 (25.2 min, run 51483637671), and `ISSUE-1210 E38 push at 375 px in Polish` (a guardian, web
  push) went silent for 9.9 minutes until the cut. E38 never renders the coordinator's section tile, and main's own
  run of 7eee7848f also failed shard 3 (every test, infrastructure). Classified as infra/budget, not this change.
- Base: the branch already contained `origin/main` (7eee7848f); nothing to merge.
- Review finding fixed: `SectionCount` built the count's class as ``tabular-nums${href ? 'text-primary' : ''}``,
  which renders `tabular-numstext-primary` and drops both classes, so the linked number was neither tabular nor in
  the primary colour the PR promises. A hand-added space was trimmed again by `yarn format`
  (`prettier-plugin-tailwindcss`; `yarn verify` first failed at `format:check`, and the format reverted the fix), so
  the class is now `cn('text-lg font-semibold tabular-nums', href && 'text-primary')`. TEST-A16 now asserts
  `text-primary` on the linked count and its absence on the plain zero, so the axe contrast scans cover the coloured
  number. The existing lesson `tailwind-class-strings-in-constants` gets this repeat (its second occurrence: by the
  AGENTS.md rule it is a candidate for promotion to a hard rule; left to the owner).
- `jest coordinator-sessions.test.ts` — 8 passed. `yarn typecheck` — passed. `yarn guard` — no blocking findings.
- `yarn test:integration:vereino --filter TEST-A16` (with the space) — 1 passed (3.7 min).
- `--filter ISSUE-493` (also renders the section tile at 375 px) — 1 passed (3.7 min).
- `--filter ISSUE-1210` (the file whose E38 hung in CI) — 4 passed (5.5 min), E38 in 27.6 s.
- `yarn verify` — first run failed at `format:check` (above); after the `cn` change all 28 steps passed.
- `--filter TEST-A16` on the final code (`cn`) — 1 passed (4.1 min).
