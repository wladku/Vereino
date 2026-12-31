# Run: new app style — owner approval, D-074 and the backlog (#2147)

- **Trigger:** cezar quick-task run `6e37c7ba-cec0-4807-af17-9c07b0403971` at the owner's request, after the owner's comment "Owner decision (2026-12-31)" on issue #2147 (approves the spec, Q-VS01…Q-VS07 as recommended).
- **Spec:** `.ai/specs/2026-12-30-vereino-new-app-style.md` (drafted in PR #2157).
- **Branch:** `docs/issue-2147-new-app-style` (from `origin/main` at `88bc10fae`).
- **Duplicate guard:** no other queued or running run for #2147; no open PR recording the approval.

## Steps

1. Read the owner decision on #2147 (author `wladku`, `OWNER`) and the spec.
2. Recorded Q-VS01…Q-VS07 as resolved (owner, 2026-12-31) in the Open Questions table; the *Blocking?* cells keep their phase values (`spec-questions:check`).
3. Status → `Ready for implementation`: the spec's own rule (every blocking open question resolved, traceability covers every requirement) is met — REQ-VS01…REQ-VS10 each have a traceability row. Phase 1 *Depends on* notes both approvals; the Final Compliance verdict reads Ready.
4. Decision record `research/decisions/D-074-new-app-style.md`: D-074 is free on `main` and on every remote branch (D-072 is in the private repository). Product brief: D74 row in *Decisions*, the counts (73 records, D-001…D-074) and the *Later decisions* line. `docs/ux-concept/references.md`: the 2026-10-27 "Open Mercato look unchanged" input points to D-074.
5. Changelog file `.ai/specs/changelog/2026-12-30-vereino-new-app-style/2026-12-31-owner-approval.md`.
6. Issues: see *Issues filed* below.

## Decisions

- One story per spec phase. The spec splits no phase into separate stories; it only allows phase 1 to ship in one or two PRs and phase 2 in two to three PRs, which the stories say without splitting them.
- LQ-01…LQ-15 filed as triage issues with the `question` label, no `cezar` label, each saying it is not to be built.
- No lesson: nothing went wrong that a future agent needs.

## Validation

- `yarn spec-changelogs:check`, `yarn spec-questions:check`, `yarn lessons:check`, `yarn glossary:check`, `yarn format:check`: pass.
- `yarn guard`: no blocking findings.
- `yarn verify`: see the PR.

## Issues filed

(filled in after filing)

## Open problems / next steps

- Phase 1 starts after this PR merges; the picker adds `cezar` to the phase 1 story.
- The owner switches production (`member` after phase 3, `all` after phase 4).
