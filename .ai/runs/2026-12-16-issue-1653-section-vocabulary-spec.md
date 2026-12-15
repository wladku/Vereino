# Run: #1653 — spec for section vocabulary for roles (D-065)

- **Date:** 2026-12-16
- **Agent / tool:** Claude Code (claude-opus-5-5), cezar run `ceb121c2` (`vereino-issue`), `om-auto-fix-issue` with the repo-local override, `om-spec-writing --autonomous`
- **Trigger:** issue #1653 labelled `cezar` (E48-S01, epic #1649)
- **Spec / issue / branch:** `.ai/specs/2026-12-16-vereino-section-vocabulary-for-roles.md`; #1653; branch `docs/issue-1653-section-vocabulary-for-roles`
- **Status:** completed (spec PR opened; Draft, waiting for the owner's answers)

## Goal

Write the design-only feature spec for D-065: the words for the person who runs a group and the person in it come with the section; labels only.

## Steps

1. Duplicate guard: only this run of #1653 queued or running. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read D-065 from PR #1652's branch (`docs/d065-d067-roles-declarations-host-venue`, not on `main` yet; not edited), the any-discipline spec (#1455), `packages/core/src/disciplines.ts`, the D-031 §2 glossary (`.ai/specs/implemented/2026-11-14-vereino-parity-navigation-and-naming.md`) and `packages/app/scripts/check-glossary.mjs`, `check-vereino-contracts.mjs` (en/pl key parity), the platform translator (`dict[key] ?? fallback ?? key`), and how notifications store `bodyKey`.
3. Counted the inventory on `ac4685cd1`: 195 keys whose Polish value says "trener"/"zawodni…" (186 club-facing in 14 modules, 9 in `pilot_register`); 87 more club-facing keys say "coach"/"player" only in English.
4. Wrote the spec from `SPEC-000-template.md`: vocabulary catalogue in `@vereino/core`, default per discipline template, whole-sentence variant keys `<key>__<vocabulary>`, club-wide and person rules, one read route, glossary-check rule, four phases, Open Questions with defaults, Ask First items Q-SV09…Q-SV11.
5. Fresh-context review (subagent, spec path only). Applied its findings: stays-list entries that would go stale, phase 4 depends on phase 2, `vocabularyT` must not forward a call site's fallback, English-only matches, phase 1 role labels are section-scoped, `person` and `groups.personSections` in phase 1, tests for guardian views and "All clubs", consistent coverage targets, member map limited to own/public sections, stored variant keys are permanent.

## Decisions

- Open Questions are kept as a table with recommended defaults (the issue asks for them for the owner), not replaced with applied autonomous defaults; the spec stays `Draft`.
- Whole-sentence variants instead of noun placeholders (Polish cases and agreement); closed list of three vocabularies instead of free text.
- Phases 1–3 need no migration; the club override (phase 4) is the only migration and is Ask First.

## Files changed

- `.ai/specs/2026-12-16-vereino-section-vocabulary-for-roles.md` (new)
- `.ai/specs/changelog/2026-12-16-vereino-section-vocabulary-for-roles/2026-12-16-initial-draft.md` (new)
- this log

## Commands and results

- `yarn spec-questions:check` — valid; `yarn spec-changelogs:check` — valid; `yarn glossary:check` — 0 problems.
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.
- No integration test: the PR changes documents only.

## Open problems / next steps

- Owner answers Q-SV01…Q-SV12 and the Ask First items on the spec PR.
- Phase 1 story after the answers; PR #1652 (D-065) should land first or together.
