# Run log — issue #1030: spec close-out VI (tick built criteria since 27 November, file the real gaps)

- **Goal:** for every spec on `main` with status `In progress` or `Ready for implementation` (2026-12-02, tip f8aa814f), and for the parent lifts spec the issue names (already `Implemented` with 17 unticked criteria), compare acceptance criteria and phase exit gates with the code merged since close-out V (#842, PR #861, 2026-11-27); tick what is built with evidence, link every open criterion to an issue, file one issue per real gap, update Status lines.
- **Trigger:** Cezar automation on the `cezar` label of #1030 (`om-auto-fix-issue`, run 7b2b52a0).
- **Issue / branch:** #1030, `docs/issue-1030-spec-close-out-vi` from `origin/main` f8aa814f.
- **Route:** `spec-pr` (docs only, `direct`); no code, no migration, no contract surface. Comment-only path updates in two scripts and one test (the moved spec's link).

## Steps

1. Duplicate guard: no other queued or running run for #1030. Claimed #1030 (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. Inventory: 19 specs in `.ai/specs/` with a lifecycle status (the reference-module activation spec is `Draft`, out of scope) plus `implemented/2026-11-28-vereino-parent-lifts.md`; listed the ~115 PRs merged since 2026-11-27.
3. Six subagents audited disjoint spec groups and edited only criteria and exit-gate lines (A: section sign-up form; B: invitation link; C: key store, many clubs, enterprise, training outlines; D: VPS, engineering standards, merge throughput; E: pilot register; F: SZSP copy view, parent lifts). Each read the merged PRs, opened the cited tests and grepped the module code; gaps came back as placeholders.
4. Coordinator: the Cezar operations specs (stall prevention, phase-level start, QA mail) against #859, which the owner closed on 2026-11-27 (QA mails confirmed, picker rule added, transcripts waived). Club management, payments, navigation and social sign-in: their gap issues (#593, #594, #603, #849) are still open and nothing merged for them, so no change.
5. Checked every test file cited in a ticked line exists (`find`); test ids without a file appear only in open lines (TEST-IL06, PR09, SZ04…SZ09) or are defined as another test (TEST-J12 = `ISSUE-628` with `inventory/enrolment.json`).
6. Filed six gap issues (below), replaced the placeholders, set three Status lines to `In progress`, moved the QA request e-mail spec to `implemented/` and rewrote every `.ai/specs/2026-11-24-qa-request-email.md` path (`SDLC.md`, `BACKWARD_COMPATIBILITY.md`, `om-open-pr` override, stall-prevention spec, two run logs, comments in `scripts/merge-train-holds.mjs`, `scripts/merge-train-plan.mjs` and `merge-train-holds.test.mjs`). One changelog file per changed spec.

## Result per spec

| Spec | Ticked now | Open → issue |
|---|---|---|
| QA request e-mail | QM-AC-02 (owner's confirmation on #859) | — → **Implemented**, moved |
| phase-level story start | — | PS-AC-02: observation only, waits for the first picker-built `phase-ready` story (#859 closed) |
| Cezar stall prevention | — | ST-AC-01 waived by the owner (#859); ST-AC-02/03 #711 |
| section sign-up form | AC-J02, J03, J04, J06, J08, J09, J11, J12 | AC-J05 + coverage → **#1034** |
| invitation link and QR (→ In progress) | IL-AC-01…06, UI states | IL-AC-07, coverage, phase 3 → **#1036** (Q-IL03) |
| key store | AC-K05 | AC-K02, K04, K06 → #740 (owner steps) |
| many clubs | AC-M01 (AC-M06 note resolved) | all ticked; staging exit gates/leftovers #852 |
| enterprise | AC-E01, E02, E04, E05, E06, coverage | all ticked; phase 2 #853 |
| training outlines | coverage (PR #883) | all ticked; V-O1/V-O2 exit gates on #671 (owner) |
| own VPS (→ In progress) | AC-H01, H02, H05, coverage | AC-H03/04/06 #955, AC-H07/08 #956, AC-H09 **#1037**, AC-H10 **#1037**, **#1038** |
| engineering standards | — (notes refreshed) | #578, #581, #855, #856 |
| merge throughput | — | MT-AC-01 re-measured 62 min → **#1039** |
| pilot register (→ In progress) | PR-AC-01…11 | PR-AC-12, UI states, coverage → #1027 (phase 4) |
| SZSP copy view | SZ-AC-01…04 | #1021, #1022, #1023 |
| parent lifts (Implemented) | LF-AC-01…15, coverage | surface states → **#1035** |
| club management, payments, navigation, social sign-in | — | unchanged (#593, #594, #603, #849) |

Status decisions: a spec moves to `implemented/` only when every criterion is ticked and no phase or exit gate is still open. Many clubs, enterprise and training outlines have every criterion ticked but open exit gates or phases (#852, #853, #671), so they stay `In progress`.

## Filed issues

- #1034 AC-J05 — browser coverage of the sign-up confirmation, status and back-office pages (`cezar`)
- #1035 parent lifts — light/dark axe scans of the Today tile, consent switch and club switch (`cezar`)
- #1036 Q-IL03 — Google activation from the invitation link, or drop phase 3 (`question`, default: no)
- #1037 VPS phase 5 — staging on the VPS, Railway removed (`blocked` on #955, #956, O-7, O-8)
- #1038 VPS phase 6 — production host, cyber_Folks in the processor register (`question`, `blocked`, law)
- #1039 MT-AC-01 — CI p50 62 min, choose the runner-capacity lever (`question`, money)

## Observations

- ENG-AC-08/09 and #855 still speak of Railway's pre-deploy step and a sibling service; under D-047 they map to `vereino-deploy`'s `migrate` step and DRILL-H01 on a fresh VPS. Not re-scoped here; the owner may amend #855.
- MT-AC-01: in run 46788516406 the integration shards waited up to ~50 min for a runner after `gate`; runner capacity, not test time, looks like the limit.
- Owner items not filed: the phase 1 QR scan with a real phone (invitation link), VPS owner actions O-1…O-12, enterprise phase 1a staging licence check, Q-LF04 and Q-J09 (lawyer batch).

## Commands and results

- `yarn spec-changelogs:check` → valid.
- `NODE_OPTIONS=--max-old-space-size=12288 yarn verify` → all 25 steps passed.
- `yarn guard` → no blocking findings; one warning (`.ai/skills/om-open-pr/SKILL.md` changed: the moved spec's path).
- No integration tests run: no test added or changed.
