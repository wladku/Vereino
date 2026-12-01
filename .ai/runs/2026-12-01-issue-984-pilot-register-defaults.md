# Run: record the applied defaults in the pilot register spec (#984)

- **Trigger:** cezar `vereino-issue` run `e5c7a213-b98a-42f3-ae1c-ceffc085edf2` for issue #984 (E34-S01), 2026-12-01.
- **Issue:** #984 — Spec: pilot register for the operator (D-048), epic #983.
- **Spec:** `.ai/specs/2026-12-01-vereino-pilot-register.md`
- **Branch:** `docs/issue-984-record-pilot-register-defaults`

## Goal

The first run (`33d62724…`, log `2026-12-01-issue-984-pilot-register-spec.md`) wrote the spec on PR #987, which merged on 2026-12-01 06:26Z with `Refs #984`, so the issue stayed open. Between that PR's opening and its merge, Cezar applied the recommended defaults on #984 (`## Default applied`, 2026-12-01 01:01Z, owner's rule of 2026-11-26), but the merged spec still showed every question as `pending` and `Status: Draft`. This run records those defaults in the spec and closes the story.

## Steps

1. Duplicate guard: the only other run for 984 (`33d62724…`) is `done`; no queued or running run before this one.
2. Read #984 (author `OWNER`), its comments and PR #987 (merged). Acceptance criteria of #984: a spec merged through a docs PR, status Draft or Ready, every requirement with phase/test id/acceptance, open questions listed, lapse rule open — all met by #987 except that the applied defaults were not recorded.
3. Claimed #984 (`in-progress`, `🤖` claim comment naming this run).
4. Updated the spec, following the precedent of the parent lifts spec (`implemented/2026-11-28-vereino-parent-lifts.md`, changelog `2026-11-28-defaults-applied.md`):
   - status line → `Ready for implementation (phases 1–3)`, naming the defaulted questions and Q-PR09 open;
   - Open Questions: Q-PR01…Q-PR08, Q-PR10, Q-PR11 → `decided by default 2026-12-01 (…)` with the recommended answer; Q-PR09 → open for the owner and the lawyer, no default, blocks only phase 4;
   - readiness verdict, `## Resolved assumptions (autonomous defaults)` and the Ask First line above phase 1 updated to match;
   - changelog file `changelog/2026-12-01-vereino-pilot-register/2026-12-01-issue-984-defaults-applied.md`.

## Decisions

- Status `Ready for implementation` rather than `Draft`: every question blocking phases 1–3 is decided; Q-PR09 blocks only phase 4 (same shape as the parent lifts spec with Q-LF04 open).
- No default for Q-PR09 (lapse rule, register retention): the issue and the default comment both exclude it (law).
- The two `AGENTS.md` exception entries of Q-PR02 are not added now; they land with the phase 1 build PR, together with the code they describe.

## Files changed

- `.ai/specs/2026-12-01-vereino-pilot-register.md`
- `.ai/specs/changelog/2026-12-01-vereino-pilot-register/2026-12-01-issue-984-defaults-applied.md`
- `.ai/runs/2026-12-01-issue-984-pilot-register-defaults.md`

## Commands and results

- `yarn spec-changelogs:check` — Spec changelogs are valid.
- `yarn spec-questions:check` — Spec Open Questions are valid.
- `yarn lessons:check` — Lessons catalog is valid.
- `yarn glossary:check` — 0 problem(s).
- `yarn secrets:check` — No secrets or real e-mail addresses found.
- `yarn format:check` — 0 unformatted.
- `yarn guard` — No blocking findings.
- Integration tests: none; docs-only change, no runtime code.

## Open problems / next steps

- Q-PR09 (lapse rule and register retention) waits for the owner and the lawyer; phase 4 stays blocked.
- The owner may override any default with `## Owner decision` on #984.
- Build stories for phases 1–3 can now be filed under epic #983.
