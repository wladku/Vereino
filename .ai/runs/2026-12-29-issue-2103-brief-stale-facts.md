# Run: brief stale facts after #2081 (#2103, P51)

- Trigger: cezar run `7893234b-1180-472c-a846-a85deaaab0de` (`vereino-issue`, label `cezar` on #2103), skill `om-auto-fix-issue`.
- Issue: #2103 (source: `.ai/analysis/2026-12-29-gap-analysis-round-4.md` section P51, PR #2091). Depends on PR #2081, merged as `a330461d1`.
- Branch: `docs/issue-2103-stale-facts-brief`. Route: `direct` (docs, facts only).
- Approval: the issue records the owner's approval of this edit of the protected brief (2026-12-28). Facts only; no decision, scope or goal changed.

## Steps

1. Duplicate guard: no other queued or running run for #2103. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Re-checked every P51 reference on `main` (`4be6355ae`). The line numbers in P51 had moved after #2081; located each fact by text.
3. Corrected in `.ai/specs/product-brief.md`:
   - Date line: notes the 2026-12-29 correction (#2103).
   - Definition of Ready (signature line and "Ready for"): D44 event photos are built through `implemented/2026-11-26-vereino-event-photos-and-image-consent.md`, no longer "need a spec".
   - Sources: the club management spec no longer says "phase 1 ready" (all phases implemented).
   - Evidence and Collection plan: the 2026-11-27 presentation "was planned" and has no note yet (three places; owner/deadline line no longer gives a passed date as the deadline).
   - Outcome gap: the gathering time exists (club spec DD-43; `activities/data/entities.ts` `gatheringMinutesBefore` on series and session).
   - A01 test: invitations go out with the family invitation e-mail (E53, `implemented/2026-12-19-vereino-family-invitations-after-import.md`) instead of "the D44 links".
   - Q06 and the DoR blocking-questions line: Q06 is answered by D34; invoicing clubs and signing processing agreements is the owner's action now that Vereino sp. z o.o. exists (since 2026-12-22, round-4 analysis `:40`).
4. Already correct after #2081 and left alone: the Product summary's "was planned for 2026-11-27" and "Next".

## Decisions

- No Polish text: the brief is an English-only repository document; "both languages" applies to UI and help texts, none of which changed.
- No spec changelog file: the brief is not a spec under `spec-changelogs:check` (#2081 added none either); the date line records the change.

## Files changed

- `.ai/specs/product-brief.md`
- `.ai/runs/2026-12-29-issue-2103-brief-stale-facts.md`

## Commands and results

- `yarn verify`: all 28 steps passed.
- `yarn guard`: no blocking findings.
- Integration tests: none (docs-only change).

## Open problems / next steps

- The owner records the 2026-11-27 presentation note when available (Collection plan).
