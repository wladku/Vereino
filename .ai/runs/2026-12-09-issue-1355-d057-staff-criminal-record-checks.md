# Run log — #1355 E42-S01: decision record D-057 (staff KRK/RPS checks) and the Enterprise spec

- **Trigger:** cezar `vereino-issue` run `fc768031-4143-404a-b333-e0d2295dff93`, skill `om-auto-fix-issue`, started 2026-12-09.
- **Issue:** #1355 (epic E42 #1354, decision D-057).
- **Branch:** `docs/issue-1355-d057-staff-criminal-record-checks` (public). The feature spec goes to the private
  Enterprise repository on its own branch and PR; no private text is copied here.

## Steps

1. Duplicate guard: no earlier queued or running run for #1355. Claimed the issue (assignee, `in-progress`, `🤖` claim
   comment naming this run, worktree and branch); renamed the branch.
2. Read D-035, D-056, the Enterprise package spec (DD-E01…DD-E09, the boundary table) and the product brief's decisions
   log; surveyed the core modules that know who works with children (`groups` memberships `coach`/`assistant`, `lifts`,
   `duties`) and the existing injection spots for the staff list, staff setup checklist and person record.
3. Wrote `.ai/specs/research/decisions/D-057-staff-criminal-record-checks.md` at decision level only (no design
   details, as the issue asks) and added row D57 to the brief's decisions log; the brief's source range now reads
   `D-001…D-057`.
4. Cloned the private repository into a private temporary directory outside the public worktree and opened a docs PR
   there with the feature spec (Open Questions with a recommended default each; Ask First items marked).

## Decisions

- **DD-E09 tension recorded openly.** The Enterprise boundary rule keeps a club's legal duties in the core; the owner
  chose Enterprise for this feature. D-057 records it as an owner exception with the reason (the duty itself stays with
  the club and can be met on paper; Enterprise adds only the register, reminders and status), and the private spec asks
  the owner to confirm it as an Open Question.
- **No design details in public.** The public record names only what the issue and epic already state publicly.

## Files changed (public)

- `.ai/specs/research/decisions/D-057-staff-criminal-record-checks.md` (new)
- `.ai/specs/product-brief.md` (row D57, source range)
- this run log

## Commands and results

- `yarn verify` — `[verify] all 27 step(s) passed` (full run on commit ae5c32523; this log edit follows).
- `yarn guard` — `No blocking findings.`
- Private spec PR opened in the Enterprise repository (#2 there); its text stays private.

## Open problems / next steps

- The owner answers the Open Questions and the Ask First items on the private spec PR; the build stories follow the spec.
- The Enterprise skeleton (#853) is not merged in the private repository yet; the spec sits under `.ai/specs/` there and
  does not conflict with it.
