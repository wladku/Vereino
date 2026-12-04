# Run: fix the follow-ups of the #1121 review in `open_events` (#1133)

- **Trigger:** cezar `vereino-issue` run `3cd1cd3e-c5af-4f5c-8a56-cda4746dc016` on the `cezar` label of #1133 (owner-authored).
- **Skill:** `om-auto-fix-issue` with the repo-local override.
- **Branch:** `fix/issue-1133-open-events-review-follow-ups`.
- **Spec:** `.ai/specs/2026-12-02-vereino-open-tournaments-external-sign-up.md` (phase 2 behaviour; no spec change: the fixes restore what BR-OE3, B-OE1 and the AGENTS.md scope rule already require).

## Steps

1. Duplicate guard: only this run for #1133. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Item 1 — duplicate-submit race (`commands/entries.ts`): the PESSIMISTIC_WRITE lookup locks only an existing row, so two
   identical submits can both insert; the loser hit `open_events_entries_org_category_entrant_live_unique` → 500. A
   unique violation aborts the Postgres transaction, so a re-read in it is impossible: `submit` now runs its transaction
   again once on that violation (the retry finds the winner and takes the BR-OE3 duplicate path: 202, a new link), with
   the dispatch ids of the rolled-back attempt dropped. `add` maps the violation to its own duplicate answer, 409
   `entry_state_conflict` (`mappingLiveEntryConflict`).
3. Item 2 — the cancel subscriber (`subscribers/club-event-cancelled.ts`): checked the emitter —
   `activities` emits `activities.club_event.cancelled` through `emitAfterCommit` with the scope in the bus options, and
   both the inline delivery and the queue worker (`@open-mercato/events` `bus.js`, `events.worker.js`) pass
   `options.tenantId/organizationId` as the subscriber context. The subscriber now uses only that trusted scope and
   returns without it; the daily job's cancellation sweep closes the entries then. The payload schema no longer
   requires the scope fields.
4. Item 3 — B-OE1 paging (`services/entry-views.ts`, `listEntries`): without a search term and outside the waiting tab
   the page is cut in SQL (`count` + `limit/offset`) and only its rows are decrypted. A search term (encrypted names)
   and the waiting tab (ordered by per-category waiting numbers) keep the in-memory path. New pure helpers
   `pageOffset` and `pageFrom` in `lib/list.ts` (unit-tested; `pageOf` now builds on them).
5. Item 4 — `categorySummaries` filters `deletedAt: null`.
6. Item 5 — `retireEventEntries` comment now says a rerun adds to the counts (and why that is right).
7. Item 6 — the honeypot `website` has no length limit in `entrySubmitSchema`: the command refuses any filled value
   before parsing, so a long whitespace-only value no longer turns into field errors.
8. Integration tests: TEST-OE02 sends the same new team four times at once (all 202, one row); TEST-OE04 pages the
   organiser's list without a search term (SQL) and with one (memory) and expects the same totals.

## Decisions

- Retry once, not in a loop: after a violation the winner is committed, so the second attempt always finds it.
- The waiting tab stays in memory: its order is the waiting number per category, which SQL ordering by `waiting_since`
  would not reproduce across categories.
- `club-event-updated.ts` uses the same `ctx ?? payload` fallback but only re-reads facts; left as is (outside the
  issue), noted in the PR.

## Commands and results

- `yarn generate`, `yarn typecheck` — clean.
- `npx jest src/modules/open_events` — 6 suites, 38 tests passed.
- `yarn test:integration:vereino --filter TEST-OE02` — 1 passed; `--filter TEST-OE04` — 1 passed; `--filter TEST-OE01`
  (the cancel subscriber's sync) — 1 passed.
- Negative check: with the retry disabled, TEST-OE02 failed with `UniqueConstraintViolationException … open_events_entries_org_category_entrant_live_unique`
  (the four concurrent submits do reach the race); retry restored.
- `yarn verify` — first run failed at `lint` with 162 errors, all in `packages/app/.ai/qa/test-results/html/trace/*.js`
  (the local Playwright report of the runs above; lessons `local-playwright-report-breaks-lint`,
  `verify-lint-scans-integration-report-and-scope-is-trusted-only`). Removed the ignored report; `yarn verify --from lint`
  — all 21 steps passed (typecheck steps passed in the first run).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- The local-report lint trap is recorded twice in lessons; per AGENTS.md it may be due for promotion to a rule (or
  `lint` could ignore `.ai/qa/test-results`). Not changed here (outside the issue).
