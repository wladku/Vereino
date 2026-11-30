# Spec for the operator's pilot register (#984)

- **Date:** 2026-12-01
- **Agent / tool:** Claude Code (Opus 5.5), cezar run `33d62724-6145-4760-a46e-43bc1f5841e4`, `om-auto-fix-issue` → feature route (`om-auto-write-spec` + `om-spec-writing`)
- **Trigger:** label `cezar` on #984 (E34-S01, epic #983)
- **Spec / issue / branch:** `.ai/specs/2026-12-01-vereino-pilot-register.md`, #984, `docs/issue-984-pilot-register-operator`
- **Status:** completed

## Goal

Write the design-only spec "Pilot register for the operator" from D-048, with the owner's choices left as Open Questions with recommended defaults, the lapse rule open with no default, new module and migrations as Ask First.

## Steps

1. Duplicate guard: no earlier queued/running run for #984. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read D-048 from PR #982's branch (`docs/d-048-pilot-register`, not merged yet), the spec template, the VPS, many-clubs and invitation-link specs.
3. Explore subagent mapped `club_core` (club creation event, settings, offboarding banner), `groups` memberships, `foundation` club jobs (only `dailyAt` / `everyMinutes`), dispatch and notifications, the isolation inventory format, `VEREINO_ENVIRONMENT`.
4. Wrote the spec, its changelog file, ran `check-spec-questions` and `check-spec-changelogs` (both valid).
5. Fresh-context review subagent (2 critical, 4 high, 6 medium, 3 low) — all applied: dedicated `operator` role instead of superadmin (DD-PR10), operator-scope audit for every command, `agreed_tier_label`, reminders only before a decision, runtime production check with a test-only allow flag, deleted clubs kept as `ended` (`club_deleted_at`, no soft delete), end-date rule for missing month days, club language for reminders, extension from today after the end, CLI/subscriber/tiers-API test TEST-PR10, named settings spot.
6. Ran `format:check`, `secrets:check`, `glossary:check`, `spec-changelogs:check`, `spec-questions:check`, `lessons:check`, `yarn guard` — all green.

## Decisions

- Operator scope as a configured tenant + organization (like the training library, DD-O10) rather than rows in the club's organization — the register must stay outside every club; flagged as Ask First (Q-PR02).
- One daily idempotent club job instead of a monthly schedule — the club-jobs engine has no monthly kind and caps `nextDueAt` at the next daily run.
- Rows are created on every instance but marked "not counted" outside production — integration tests and staging can exercise the register without reminders.
- No autonomous defaults applied: the story asks to keep the owner's choices open; Q-PR09 (lapse rule) carries no recommendation.
- The story says "operator-only features (superadmin)"; the spec recommends a dedicated `operator` role instead because a superadmin can open every club's children's records — surfaced as Q-PR03 option (b) for the owner.
- No mockups/screenshots: text mockups only; no browser evidence for a design-only PR.

## Files changed

- `.ai/specs/2026-12-01-vereino-pilot-register.md` (new)
- `.ai/specs/changelog/2026-12-01-vereino-pilot-register/2026-12-01-initial-draft.md` (new)
- `.ai/runs/2026-12-01-issue-984-pilot-register-spec.md` (this log)

## Commands and results

- `node scripts/check-spec-questions.mjs` → valid
- `node scripts/check-spec-changelogs.mjs` → valid
- `yarn format:check`, `secrets:check`, `glossary:check`, `spec-changelogs:check`, `spec-questions:check`, `lessons:check` → all pass; `yarn guard` → no blocking findings. The full `yarn verify` (typecheck, tests, build) was not run locally: the change touches only Markdown under `.ai/`; CI runs it.

## Open problems

- Q-PR01…Q-PR11 await the owner; Q-PR09 also the lawyer.
- The spec cites D-048, which lands with PR #982.

## Next steps

- Owner answers the Open Questions; the decision session labels phases `phase-ready`; build stories per phase.
