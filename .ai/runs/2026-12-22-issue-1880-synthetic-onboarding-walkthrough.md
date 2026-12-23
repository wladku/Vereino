# Run: one synthetic walkthrough of the onboarding flow (E53 + E54), issue #1880

- **Trigger:** cezar `vereino-issue` run `b087a949`, skill `om-auto-fix-issue 1880`. The issue was opened by the owner from gap analysis round 2 (P20), decision on #1859: "run **one** `om-synthetic-users` walkthrough on the E53 and E54 specs".
- **Issue / branch:** #1880 / `docs/issue-1880-synthetic-onboarding-walkthrough`.
- **Specs walked:** `.ai/specs/2026-12-19-vereino-club-start-checklist.md` (E54) and `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md` (E53).

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for 1880. Claimed the issue: assignee, `in-progress`, 🤖 claim comment.
2. Read the skill `om-synthetic-users` and its references, both specs, the brief and the research files. The real interview notes are not in the repository, so the personas rest on the brief's quotations of them.
3. Composed the panel: adversary stance (brief mode `own`), 5 segments × 2 runs. I asked the owner to confirm it (the skill's one confirmation stop); the owner told the run to proceed autonomously, which I took as "run as proposed".
4. Reserved the session directory `.ai/analysis/synthetic-walkthroughs/2026-12-22-onboarding-e53-e54-session-001/`. Wrote the subject excerpt (`subject-excerpt.md`) and the persona snapshot with source tags (`personas.md`).
5. Ran 10 persona subagents (P01–P10), each in its own fresh context, with a stripped persona block, eight past-tense questions with attached passages, four balanced yes/no questions, a decision simulation under varied pressures, and the narrative walk. Each wrote `transcripts/run-{n}-P{nn}.md`.
6. Checked one fact the findings lean on in code: the club invitation link lives 48 hours, and the e-mail is sent as "<club> via Vereino" with the subject "Your invitation to {club}" (`foundation/services/accounts.ts`). This was added to the report as an interviewer note that weakens finding M2 and part of B5.
7. Consolidated: 19 findings survived both runs (5 barriers, 10 missing cases, 4 contradictions). I also wrote up three outliers and the "seen once" items, measured acquiescence (10 yes, 13 no, 17 no basis) and saturation (not reached), and recorded parity as skipped.
8. Wrote `report.md`, `.ai/specs/research/personas.md` (index of the panel), `.ai/specs/research/calibration.md` (parity skipped, no number) and the brief's *Hypotheses to test* section and its synthetic counter.

## Decisions

- **Report location:** `.ai/analysis/` as the issue asks, not the skill's default `research/walkthroughs/`. The shared `personas.md` and `calibration.md` stay in `.ai/specs/research/`, where the skill and `om-ux-review-pr` look for them.
- **Brief edit:** the skill itself never edits the brief (that is `om-discover --refresh`). The owner's issue explicitly asks for the brief's hypotheses line to be updated, so only that section and the "Synthetic hypotheses outside Coverage" counter changed. Coverage and the claims are untouched.
- **Subagents wrote their own transcript files.** This is a small departure from the skill's read-only persona subagents, to keep the coordinator's context small. Their inputs were limited as the skill requires; they never saw the brief's assumptions or each other's answers.
- **Follow-ups** are proposed in the report, not filed (issue: "proposed follow-ups (not filed)").

## Files changed

- `.ai/analysis/synthetic-walkthroughs/2026-12-22-onboarding-e53-e54-session-001/`: `report.md`, `personas.md`, `subject-excerpt.md`, `transcripts/run-1-P01.md` … `run-2-P10.md` (10 files)
- `.ai/specs/research/personas.md`, `.ai/specs/research/calibration.md` (new)
- `.ai/specs/product-brief.md` (*Hypotheses to test* and the synthetic counter)
- this run log

## Commands and results

- Quality scan of the transcripts: no stated-preference question and no persona mentioning research or "people like me" (grep, 0 hits in all 10 files).
- Privacy scan: no e-mail address, phone number or real name in the session files.
- `yarn guard`: "No blocking findings".
- `yarn verify`: all 28 steps passed (lint shows one existing warning in `packages/ui/src/member/error-summary-model.ts`, not from this change).
- `yarn lessons:check`, `yarn secrets:check`, `yarn glossary:check`, `yarn format:check`: passed.

## Open

- Parity cannot run until real interview notes (or a held-out summary) exist in a place the skill can read.
- `Next:` `om-spec-writing` for the E53 questions the report proposes, if the owner wants them.
