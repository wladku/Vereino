# Run: brief second stale-facts pass (#2137, P62)

- Trigger: cezar run `6bc38205-de0c-4773-9760-e6c2066c095b` (`vereino-issue`, label `cezar` on #2137), skill `om-auto-fix-issue`.
- Issue: #2137 (source: `.ai/analysis/2026-12-30-gap-analysis-round-5.md` section P62). Follow-up to #2103 (PR #2115).
- Branch: `docs/issue-2137-product-brief-stale-facts`. Route: `direct` (docs, facts only).
- Approval: the issue records the owner's approval of this edit of the protected brief (2026-12-30). Facts only; no decision, scope or goal changed.

## Steps

1. Duplicate guard: no other queued or running run for #2137. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Re-checked every P62 reference on `main` (`30312dd5a`):
   - grant settlement, usage statistics and the CRM carry "Moved to Enterprise (D-063)" banners
     (`2026-12-08-vereino-grant-settlement.md:6`, `2026-12-09-vereino-operator-usage-statistics.md:6`,
     `2026-12-10-vereino-operator-crm.md:6`);
   - both halves of the A01 measurement are on `main`: `31054a5d7` (#2050, activation report) and `83683c586`
     (#2097, declaration share per group);
   - calendar feed: both phases built, only TEST-CF08 open (`2026-12-19-vereino-calendar-subscription-feed.md:4`);
     fixture import: phases 0–2 built, phase 3 waits for Q-FI04 (`2026-12-19-vereino-fixture-import.md:4`).
3. Corrected in `.ai/specs/product-brief.md`:
   - Date line: notes the 2026-12-30 correction (#2137).
   - Product summary, Grants (D56): named only, moved to Enterprise (D63); A10 and N07 kept.
   - Later decisions: D60 and D62 marked Enterprise, as D64, D67 and D70 already were.
   - What remains uncertain: the A01 line no longer says "no step yet tests"; it says the test is built (#2050,
     #2097) and not yet measured at a real club.
   - Next: dropped "answer the grant settlement spec's open questions"; the banner says they are not answered in this
     repository. The 2026-11-27 presentation note stays, as #2103 decided.
   - Scope: the D56, D60 and D62 rows are named only, with their move to Enterprise; no details.
   - Later: the calendar feed and the fixture import are "taken back and since built", with what is still open.

## Decisions

- *Decisions* rows D56, D60 and D62 left as written: the decision log is history, and the D63 row records the move.
- The "Next" sentence on grant settlement was not listed in P62 but repeated the same stale fact (an Enterprise item
  with detail in the core brief); removed with the rest.
- No Polish text: the brief is an English-only repository document; no UI or help text changed.
- No spec changelog file: the brief is not a spec under `spec-changelogs:check`; the date line records the change.

## Files changed

- `.ai/specs/product-brief.md`
- `.ai/runs/2026-12-30-issue-2137-brief-stale-facts.md`

## Commands and results

- `yarn verify`: steps generate…typecheck:qa passed; lint stopped once without an error line (exit 1 after 6 min under load), `yarn lint` alone in `packages/app` then exited 0; `yarn verify --from lint`: all 23 remaining steps passed.
- `yarn guard`: no blocking findings.
- Integration tests: none (docs-only change).

## Open problems / next steps

- The owner records the 2026-11-27 presentation note when available (Collection plan).
