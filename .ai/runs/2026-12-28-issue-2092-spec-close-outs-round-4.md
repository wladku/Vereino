# Run: spec close-outs, round 4 (#2092)

- **Goal:** the four rows of gap analysis round 4, section P39 (`.ai/analysis/2026-12-29-gap-analysis-round-4.md`, PR
  #2091, still open; read from its branch `docs/issue-2089-gap-analysis-round-four`). Docs only.
- **Trigger:** cezar run `d662edea-ef26-48ba-bfb2-9621afee8077`, issue #2092 labelled `cezar` (owner decision of
  2026-12-28). Skill `om-auto-fix-issue` with the repo-local override.
- **Branch:** `docs/issue-2092-spec-closeouts-round-4`, base `main` at `8b5dab768`.

## Steps

1. Duplicate guard: no other queued or running run for #2092. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Re-checked every file reference of P39 on `main`:
   - season plan spec `:6` and `:21` still said "design-only: nothing is built" and "*Proposed, not built.*"; PRs
     #2032, #2034, #2038, #2036 and #2044 merged; tests `training/TEST-SP00`…`TEST-SP15`, `ISSUE-2035-…` and
     `ISSUE-2042-…` exist;
   - `.ai/specs/capabilities/training-outlines.md` lacked the #2035 and #2042 scenarios the spec has;
   - grant settlement spec status still "Draft — waits for the owner's answers"; #1344 closed 2026-12-19 with the
     owner's decision (built in the Enterprise package, D-063), PR #1361 closed; `grant_settlement` sits in the
     `enterprise-switch` block of `packages/app/src/modules.ts`;
   - family invitations changelog folder had no entry for #2069, #2072, #2076 or #2084 (all merged 2026-12-28).
3. Edits (below), one changelog file per change, run log.

## Decisions

- Grant settlement: banner, not archive. The usage statistics and CRM specs, moved under the same decision, keep their
  folder and status line with a banner; this spec follows them. The banner names only what is public already (D-063,
  #1344, #1361, the module id in `modules.ts`).
- The capability file gets the two scenarios with a `Frozen by:` line naming the regression test of each fix.
- No catalogue text is added, so no en/pl pair is needed; no code changes; no issue closed (housekeeping of P39 is the
  owner's).

## Files changed

- `.ai/specs/implemented/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines.md`
- `.ai/specs/capabilities/training-outlines.md`
- `.ai/specs/2026-12-08-vereino-grant-settlement.md`
- `.ai/specs/changelog/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines/2026-12-28-issue-2092-close-out-round-4.md`
- `.ai/specs/changelog/2026-12-08-vereino-grant-settlement/2026-12-28-issue-2092-moved-to-enterprise.md`
- `.ai/specs/changelog/2026-12-19-vereino-family-invitations-after-import/2026-12-28-issue-20{48,50,52,58}-*.md`
- this run log

## Commands and results

- `yarn spec-changelogs:check`: "Spec changelogs are valid".
- `yarn verify`: `[verify] all 28 step(s) passed` (jest 4380 passed; one pre-existing lint warning in
  `packages/ui/src/member/error-summary-model.ts`, not a failure).
- `node scripts/guard.mjs --base origin/main`: "No blocking findings."
- No integration test: docs only, no test added or changed.

## Open problems / next steps

- Owner housekeeping from P39: epics #1756, #1757, #2025 have every story closed; #1664 is fixed by #2041.
