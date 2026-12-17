# Run: issue #1691 — spec for the exercise library for training outlines (D-069)

- **Trigger:** Cezar run `37aa2218-ac88-49d7-8553-432d4b8f656d` (`om-auto-fix-issue`, workflow `vereino-issue`), issue labelled `cezar` on 2026-12-17.
- **Issue:** https://github.com/wladku/Vereino/issues/1691 (epic E52 #1690, decision D-069 in PR #1689, not yet on `main`).
- **Branch:** `docs/issue-1691-exercise-library-spec`.
- **Spec:** `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md` (Draft).

## Goal

Write the design-only feature spec the issue asks for, with Open Questions and Ask First items, and open a spec PR with `documentation` and `skip-qa`.

## Steps

1. Duplicate guard: no other queued or running run for #1691. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
2. Read D-069 from PR #1689's branch (`docs/d068-coach-attendance-stats`) without editing it; read the training outlines spec (D-038), the any-discipline and section vocabulary specs, and the `training` module code (`lib/outline.ts`, `lib/images.ts`, `lib/library.ts`, `services/library.ts`, `data/entities.ts`, `acl.ts`, the editors and contributors).
3. Invoked `om-spec-writing` (`--autonomous`), followed `SPEC-000-template.md` and `.ai/guides/spec-delivery.md`; kept the repository's Open Questions table (each with a recommended default) instead of the skill's "Resolved assumptions" block, because `AGENTS.md`/`SDLC.md` and the issue require Open Questions answered by the owner.
4. A fresh-context subagent reviewed the spec against the code (2 critical, 5 high, 5 medium, 3 low findings). Applied: `origin` made server-owned (a forged origin could fake a use and unlock rating); per-exercise credits carry the club name only (author names would have spread into other clubs' outlines without consent and escaped `stripAuthorName`); the stale-ref check uses a content hash instead of the entry's `updated_at` (which ratings move); the queries needing a `subject` filter are listed; tag filters on outline exercises defined (BR-EX2a); both strict part schemas covered with a field-level `.catch`; starter exercises record uses; entry discipline corrected per club by a shell command; `(starter_key, language)` unique and removal by status; the terms re-acceptance stated; undo releases the copied image; public route test TEST-EX12; phase 2 serves outline exercises only; club exercises without a section. Kept one spec (the issue asks for the starter base as its own phase), with the trade-off written into Q-EX16.
5. `yarn verify` run.

## Decisions and reasons

- **Exercises of published outlines are not copied** (DD-EX04): the search expands listed entries' parts, so withdrawal takes effect at once and no new write path can leak a withdrawn exercise.
- **One library table for shared and starter exercises** (DD-EX02) and **a `subject` column on the existing rating/use/report tables** (DD-EX06): reuses the erasure, moderation and aggregate code.
- **Fixed tag lists per discipline** in `@vereino/core` (DD-EX07), age categories by template value, so shared filters work across clubs.
- **Starter base as reviewed content files** loaded by a shell command (DD-EX13): no operator UI exists.
- Legal items written as ⚠ L-EX1…L-EX4 with working defaults, for the batched lawyer list.

## Files changed

- `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md` (new)
- `.ai/specs/changelog/2026-12-17-vereino-exercise-library-for-outlines/2026-12-17-initial-draft.md` (new)
- `.ai/runs/2026-12-17-issue-1691-exercise-library-spec.md` (this log)

## Commands and results

- `yarn spec-questions:check` — valid; `yarn spec-changelogs:check` — valid; `yarn glossary:check` — 0 problems.
- `yarn verify` — `[verify] all 27 step(s) passed` (exit 0); after the review edits `yarn spec-questions:check`, `yarn spec-changelogs:check` and `yarn format:check` (0 unformatted) rerun green; `yarn guard` — no blocking findings.

## Open problems / next steps

- The owner answers Q-EX01…Q-EX16 and the Ask First items Q-EX10…Q-EX13 on the spec PR.
- D-069 lands with PR #1689; the spec names it by path, not by a link, until then.
- After acceptance: file stories E52-S02…E52-S06 for the five phases.
