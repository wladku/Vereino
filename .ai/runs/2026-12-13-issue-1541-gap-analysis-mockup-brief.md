# Gap analysis against the mockup and brief: 10 small ready stories (#1541)

- **Date:** 2026-12-13
- **Agent / tool:** Claude Code (Opus 5.5) under cezar, run `28a3f2e3-0986-4d16-a139-6b2709ab8462`, skill `om-auto-fix-issue` with `om-prepare-issue` for filing.
- **Trigger:** issue #1541 labelled `cezar` (owner decision 2026-12-13: the public backlog has no ready issue).
- **Issue / branch:** #1541, `docs/issue-1541-gap-analysis-mockup-brief`.
- **Status:** completed.

## Goal

Compare the app on `main` with the mockup (D-031) and the product brief, phone first except for the administrator, and file 5–10 small ready stories without migrations, new modules, dependencies, contracts, lawyer answers or held work; post the report on #1541.

## Steps

1. Duplicate guard: no other queued or running run for #1541. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Four read-only subagents compared the mockup screens with the app: parent phone (M-01…M-19), staff phone (M-04, M-05, M-12, M-15, M-18, M-20…M-25), public pages (P-01…P-07, M-14, M-19), admin panel (B-01…B-34).
3. Re-checked each chosen claim in code (calendar item builder, Today payments widget, ward entry, payment return page, coordinator features in `packages/core/src/roles.ts` and the medical command, club event update schema, coach campaign card, group route fields, public schedule and section views).
4. Dedupe against the 57 open issues, open PRs and ~1,430 issues and PRs closed since 2026-11-01: no duplicate.
5. Filed #1544–#1553 with `om-prepare-issue`'s body template, category, priority, `risk-low` and `cezar` labels, and a label-rationale comment each.
6. Wrote the report `.ai/analysis/2026-12-13-mockup-brief-gap-analysis.md` and posted it on #1541.

## Decisions

- The `om-gap-analysis` batch engine was not run: it grades requirements against the platform (Open Mercato) with a `platform` config this repository lacks, and stops for interactive confirmations. Its evidence rule was kept (mockup line + app file, re-checked).
- Candidates that need an additive response field (M-14 place and deadline, M-13 place, P-01 tile, M-18 total, group medical badge) went to the owner questions, because the issue excludes contract changes.
- The coach units link (M-24) waits for #1542 (A05), which touches the same screen.
- Ten stories, the issue's maximum; six more small candidates are listed in the report for a later pass.

## Files changed

- `.ai/analysis/2026-12-13-mockup-brief-gap-analysis.md`
- `.ai/runs/2026-12-13-issue-1541-gap-analysis-mockup-brief.md`

## Commands and results

- `gh api` issue create × 10, comment × 12 — all succeeded (one GraphQL timeout on the first claim comment; retried over REST).
- No `yarn verify`: documentation only, no code changed.

## Open problems

- The ten owner questions in the report.

## Next steps

- The orchestrator picks up #1544–#1553 (`om-auto-fix-issue`).
- The owner answers the report's questions on #1541.
