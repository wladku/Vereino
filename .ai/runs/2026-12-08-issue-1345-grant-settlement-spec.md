# Run: #1345 — spec for the grant settlement module, decision record D-056 and brief update

- **Trigger:** cezar task `6ddf7cd3` (workflow `vereino-issue`, skill `om-auto-fix-issue`), issue #1345 labelled `cezar` (epic #1344, E41).
- **Issue / spec:** #1345; new spec `.ai/specs/2026-12-08-vereino-grant-settlement.md` (Draft); decision `.ai/specs/research/decisions/D-056-grant-settlement-module.md`.
- **Branch:** `docs/issue-1345-grant-settlement-module-spec`.
- **Route:** `spec-pr` (docs only, design only; no code, no migration).

## Steps

1. Duplicate guard: the runs API listed only this run for #1345. Issue and epic authored by the owner (`OWNER`). Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. Read D-016, D-018, D-029, D-034, D-037, D-050, D-055 (format), the product brief (N07, D16, D18, A10, A11, Q13, collection plan), `SPEC-000-template.md`, the facility season rentals spec (style), the Enterprise spec's boundary table (DD-E09), and the entities of `payments`, `activities`, `people`, `club_core`.
3. Findings that shaped the spec:
   - Vereino holds no club costs: `payments` keeps money coming in, and the bank import skips debits (`payments_bank_transactions`). The cost register is new.
   - PDF exports today are print pages (`training` outline, `open_events` start list); CSV through report routes (`facilities` owner report). No XLSX library is installed, so XLSX is an Ask First dependency.
   - The Enterprise spec lists grant settlement as Enterprise, while its rule DD-E09 (2) keeps a club's legal duties in the core: recorded as Q-G01.
   - "Grant" already means a role grant (`club_admin`, `treasurer`) in Vereino; the module id is `grant_settlement` to avoid the clash.
4. Wrote D-056; added update notes to D-016 (grants part superseded) and D-018 (open question closed).
5. Product brief: sources range D-001…D-056; decision summary "Grants"; scope (added 2026-12-08, Later line); N07 narrowed; D16 and D18 statuses; new row D56; A11 importance and consequence; Q13 answer; the D18 collection plan entry.
6. Wrote the spec (Draft): REQ-G01…G13, DD-G01…G14, data model of five tables, API and command contracts with the assign command's lock order, 14 integration tests, four phases (XLSX optional), Open Questions Q-G01…Q-G17 with recommended defaults; Ask First items Q-G12 (new module, two migrations, `activities` DI read service) and Q-G13 (XLSX dependency).
7. Spec changelog entry `.ai/specs/changelog/2026-12-08-vereino-grant-settlement/2026-12-08-initial-draft.md`.

## Decisions

- One spec, four phases: the double-claim block and the registers first (largest risk), the statement second, attendance third (most privacy questions), XLSX last and only on a yes.
- Recommended defaults favour the smallest safe choice: core not Enterprise, document as the cost unit, VAT switch per grant, counts instead of named lists, no XLSX, no reminders.
- The Enterprise spec's boundary row is not edited here; the phase 1 PR corrects it once Q-G01 is answered.
- No backlog rows added: the issue asks for three files; the stories are cut after the owner answers.

## Files changed

- `.ai/specs/research/decisions/D-056-grant-settlement-module.md` (new)
- `.ai/specs/research/decisions/D-016-keep-grants-and-coaching-tools-out.md`, `D-018-grant-settlement-discovery-track.md` (update notes)
- `.ai/specs/product-brief.md`
- `.ai/specs/2026-12-08-vereino-grant-settlement.md` (new)
- `.ai/specs/changelog/2026-12-08-vereino-grant-settlement/2026-12-08-initial-draft.md` (new)
- this run log

## Commands and results

See the PR body for the gate result (`yarn verify`).

## Open problems / next steps

- The owner answers Q-G01…Q-G17 and the Ask First items on the PR; then the spec goes to `Ready for implementation` and the phase stories are filed.
- Lawyer list: Q-G03 (VAT), Q-G06 (participant list and GDPR basis), Q-G10 (retention), Q-G15.
